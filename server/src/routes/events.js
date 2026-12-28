import express from 'express';
import { eventDto, canEditEvent, isMemberOf } from '../dto.js';
import { parseLocalDateTime, formatLocal, timeOf, addDays } from '../time.js';
import { createNotifier } from '../notify.js';
import {
  asyncHandler,
  badRequest,
  forbidden,
  notFound,
  requireInt,
  requireString,
  optionalString,
  requireDate,
  requireTime,
  requireUrl,
  requireIdList,
} from '../validate.js';

const MAX_RANGE_DAYS = 70;

function dayDiff(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function eventRoutes(store) {
  const router = express.Router();
  const notifier = createNotifier(store);

  const getEvent = (id) => {
    const row = store.get('SELECT * FROM events WHERE id = ?', id);
    if (!row) throw notFound('Событие не найдено');
    return row;
  };

  const assertDeptExists = (id) => {
    const dept = store.get('SELECT * FROM departments WHERE id = ?', id);
    if (!dept) throw badRequest('Департамент не найден');
    return dept;
  };

  const validateImpacts = (ids, ownerDeptId) => {
    const unique = [...new Set(ids)].filter((id) => id !== ownerDeptId);
    for (const id of unique) assertDeptExists(id);
    return unique;
  };

  const replaceImpacts = (eventId, deptIds) => {
    store.run('DELETE FROM event_impacts WHERE event_id = ?', eventId);
    for (const deptId of deptIds) {
      store.run(
        'INSERT OR IGNORE INTO event_impacts (event_id, department_id) VALUES (?, ?)',
        eventId,
        deptId
      );
    }
  };

  // События, которые могут повлиять на департамент в заданном интервале.
  const findConflicts = ({
    departmentId,
    startDate,
    startTime,
    durationMinutes,
    excludeEventId,
  }) => {
    const start = Date.parse(formatLocal(parseLocalDateTime(startDate, startTime)));
    const end = start + durationMinutes * 60_000;
    // Событие может начаться максимум за сутки до нового и пересечь полночь,
    // поэтому берём соседние даты и сравниваем точные интервалы.
    const rows = store.all(
      `SELECT * FROM events
       WHERE substr(start_at, 1, 10) BETWEEN ? AND ?
       ORDER BY start_at, id`,
      addDays(startDate, -1),
      addDays(startDate, 1)
    );
    return rows.filter((row) => {
      if (excludeEventId && row.id === excludeEventId) return false;
      const existingStart = Date.parse(row.start_at);
      const existingEnd = existingStart + row.duration_minutes * 60_000;
      if (existingStart >= end || existingEnd <= start) return false;
      return Boolean(
        store.get(
          'SELECT 1 AS ok FROM event_impacts WHERE event_id = ? AND department_id = ?',
          row.id,
          departmentId
        )
      );
    });
  };

  // GET /api/events?from=YYYY-MM-DD&to=YYYY-MM-DD
  router.get(
    '/events',
    asyncHandler(async (req, res) => {
      const from = req.query.from;
      const to = req.query.to;
      requireDate(from, 'дата начала');
      requireDate(to, 'дата окончания');
      const span = dayDiff(from, to);
      if (span < 0) throw badRequest('Начало периода больше конца');
      if (span > MAX_RANGE_DAYS) throw badRequest('Слишком большой период');

      const rows = store.all(
        `SELECT * FROM events
         WHERE substr(start_at, 1, 10) >= ? AND substr(start_at, 1, 10) <= ?
         ORDER BY start_at, id`,
        from,
        to
      );
      res.json({ events: rows.map((row) => eventDto(store, row, req.user)) });
    })
  );

  // GET /api/events/search?q=... — сквозной поиск по названию, ссылке и примечанию
  const MAX_SEARCH_RESULTS = 25;
  const normalizeForSearch = (value) =>
    String(value).toLocaleLowerCase('ru').replace(/ё/g, 'е');

  router.get(
    '/events/search',
    asyncHandler(async (req, res) => {
      const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!query) {
        res.json({ events: [], total: 0 });
        return;
      }
      if (query.length > 200) throw badRequest('Слишком длинный поисковый запрос');
      const needle = normalizeForSearch(query);
      const rows = store.all('SELECT * FROM events ORDER BY start_at DESC, id DESC');
      // LIKE в SQLite не умеет регистронезависимый поиск по кириллице,
      // поэтому фильтруем в JS (объём календаря это позволяет).
      const matched = rows.filter((row) =>
        [row.title, row.project_url, row.notes].some(
          (value) =>
            typeof value === 'string' && normalizeForSearch(value).includes(needle)
        )
      );
      res.json({
        events: matched
          .slice(0, MAX_SEARCH_RESULTS)
          .map((row) => eventDto(store, row, req.user)),
        total: matched.length,
      });
    })
  );

  // POST /api/events/conflicts — события, которые могут повлиять на департамент
  // в интервале [startDate startTime; +durationMinutes].
  router.post(
    '/events/conflicts',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const departmentId = requireInt(body.departmentId, 'департамент');
      assertDeptExists(departmentId);
      const startDate = requireDate(body.startDate, 'дата начала');
      const startTime = requireTime(body.startTime, 'время начала');
      const durationMinutes = requireInt(body.durationMinutes ?? 60, 'длительность', {
        min: 15,
        max: 1440,
      });
      const excludeEventId =
        body.excludeEventId === undefined || body.excludeEventId === null
          ? null
          : requireInt(body.excludeEventId, 'id события');

      const conflicts = findConflicts({
        departmentId,
        startDate,
        startTime,
        durationMinutes,
        excludeEventId,
      });
      res.json({ conflicts: conflicts.map((row) => eventDto(store, row, req.user)) });
    })
  );

  // POST /api/events
  router.post(
    '/events',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const title = requireString(body.title, 'Название', { max: 200 });
      const departmentId = requireInt(body.departmentId, 'департамент');
      assertDeptExists(departmentId);
      if (req.user.role !== 'admin' && !isMemberOf(store, req.user.id, departmentId)) {
        throw forbidden('Создавать события может только участник департамента или администратор');
      }
      const startDate = requireDate(body.startDate, 'дата начала');
      const startTime = requireTime(body.startTime, 'время начала');
      const durationMinutes = requireInt(body.durationMinutes ?? 60, 'длительность', {
        min: 15,
        max: 1440,
      });
      const projectUrl = requireUrl(body.projectUrl);
      const notes = optionalString(body.notes, 'примечание', { max: 2000 });
      const impactIds = validateImpacts(
        requireIdList(body.impactDepartmentIds ?? [], 'влияние'),
        departmentId
      );
      const startAt = formatLocal(parseLocalDateTime(startDate, startTime));
      // Обходить пересечение с влияющими событиями может только администратор.
      if (req.user.role !== 'admin') {
        const conflicts = findConflicts({
          departmentId,
          startDate,
          startTime,
          durationMinutes,
        });
        if (conflicts.length > 0) {
          const dept = store.get('SELECT name FROM departments WHERE id = ?', departmentId);
          throw forbidden(
            `На это время уже есть события, которые могут повлиять на департамент «${
              dept?.name ?? ''
            }». Создать событие с пересечением может только администратор.`
          );
        }
      }
      const now = new Date().toISOString();
      const result = store.transaction(() => {
        const info = store.run(
          `INSERT INTO events
             (title, department_id, start_at, duration_minutes, project_url, notes,
              created_by, updated_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          title,
          departmentId,
          startAt,
          durationMinutes,
          projectUrl,
          notes,
          req.user.id,
          req.user.id,
          now,
          now
        );
        const id = Number(info.lastInsertRowid);
        replaceImpacts(id, impactIds);
        return id;
      });

      const dto = eventDto(store, getEvent(result), req.user);
      notifier.eventCreated(dto, req.user);
      res.status(201).json({ event: dto });
    })
  );

  // PATCH /api/events/:id — полное обновление полей из формы
  router.patch(
    '/events/:id',
    asyncHandler(async (req, res) => {
      const id = requireInt(req.params.id, 'id события');
      const row = getEvent(id);
      if (!canEditEvent(store, req.user, row)) {
        throw forbidden('Редактировать событие может только департамент-владелец или администратор');
      }
      const body = req.body || {};
      const title = requireString(body.title, 'Название', { max: 200 });
      const departmentId = requireInt(body.departmentId, 'департамент');
      assertDeptExists(departmentId);
      if (
        req.user.role !== 'admin' &&
        !isMemberOf(store, req.user.id, departmentId)
      ) {
        throw forbidden('Нельзя передать событие в департамент, в котором вы не состоите');
      }
      const startDate = requireDate(body.startDate, 'дата начала');
      const startTime = requireTime(body.startTime, 'время начала');
      const durationMinutes = requireInt(body.durationMinutes ?? 60, 'длительность', {
        min: 15,
        max: 1440,
      });
      const projectUrl = requireUrl(body.projectUrl);
      const notes = optionalString(body.notes, 'примечание', { max: 2000 });
      const impactIds = validateImpacts(
        requireIdList(body.impactDepartmentIds ?? [], 'влияние'),
        departmentId
      );

      const startAt = formatLocal(parseLocalDateTime(startDate, startTime));
      // Правка названия/ссылки/примечания не проверяется; при изменении
      // времени, длительности или департамента обходить пересечение может
      // только администратор.
      const timeOrDeptChanged =
        departmentId !== row.department_id ||
        startAt !== row.start_at ||
        durationMinutes !== row.duration_minutes;
      if (timeOrDeptChanged && req.user.role !== 'admin') {
        const conflicts = findConflicts({
          departmentId,
          startDate,
          startTime,
          durationMinutes,
          excludeEventId: id,
        });
        if (conflicts.length > 0) {
          const dept = store.get('SELECT name FROM departments WHERE id = ?', departmentId);
          throw forbidden(
            `На это время уже есть события, которые могут повлиять на департамент «${
              dept?.name ?? ''
            }». Сохранить событие с пересечением может только администратор.`
          );
        }
      }
      const now = new Date().toISOString();
      store.transaction(() => {
        store.run(
          `UPDATE events SET title = ?, department_id = ?, start_at = ?, duration_minutes = ?,
             project_url = ?, notes = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
          title,
          departmentId,
          startAt,
          durationMinutes,
          projectUrl,
          notes,
          req.user.id,
          now,
          id
        );
        replaceImpacts(id, impactIds);
      });

      const dto = eventDto(store, getEvent(id), req.user);
      notifier.eventUpdated(dto, req.user);
      res.json({ event: dto });
    })
  );

  // POST /api/events/:id/move — перенос drag&drop (смена дня и/или времени)
  router.post(
    '/events/:id/move',
    asyncHandler(async (req, res) => {
      const id = requireInt(req.params.id, 'id события');
      const row = getEvent(id);
      if (!canEditEvent(store, req.user, row)) {
        throw forbidden('Переносить событие может только департамент-владелец или администратор');
      }
      const body = req.body || {};
      const date = requireDate(body.date, 'дата');
      const startTime = body.startTime ? requireTime(body.startTime, 'время') : timeOf(row.start_at);
      // Обходить пересечение с влияющими событиями может только администратор.
      if (req.user.role !== 'admin') {
        const conflicts = findConflicts({
          departmentId: row.department_id,
          startDate: date,
          startTime,
          durationMinutes: row.duration_minutes,
          excludeEventId: row.id,
        });
        if (conflicts.length > 0) {
          const dept = store.get('SELECT name FROM departments WHERE id = ?', row.department_id);
          throw forbidden(
            `На это время уже есть события, которые могут повлиять на департамент «${
              dept?.name ?? ''
            }». Перенести событие может только администратор.`
          );
        }
      }
      const startAt = formatLocal(parseLocalDateTime(date, startTime));
      const now = new Date().toISOString();
      store.run(
        'UPDATE events SET start_at = ?, updated_by = ?, updated_at = ? WHERE id = ?',
        startAt,
        req.user.id,
        now,
        id
      );
      const dto = eventDto(store, getEvent(id), req.user);
      notifier.eventMoved(dto, req.user, row.start_at);
      res.json({ event: dto });
    })
  );

  // DELETE /api/events/:id
  router.delete(
    '/events/:id',
    asyncHandler(async (req, res) => {
      const id = requireInt(req.params.id, 'id события');
      const row = getEvent(id);
      if (!canEditEvent(store, req.user, row)) {
        throw forbidden('Удалять событие может только департамент-владелец или администратор');
      }
      const dto = eventDto(store, row, req.user);
      store.run('DELETE FROM events WHERE id = ?', id);
      notifier.eventDeleted(dto, req.user);
      res.json({ ok: true });
    })
  );

  return router;
}
