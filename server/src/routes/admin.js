import express from 'express';
import { userDto, departmentDto, listDepartments, listHolidays, settingsDto } from '../dto.js';
import { hashPassword } from '../auth.js';
import { nowIso } from '../time.js';
import {
  asyncHandler,
  badRequest,
  conflict,
  forbidden,
  notFound,
  requireInt,
  requireString,
  optionalString,
  requireDate,
  requireLogin,
  requirePassword,
  requireRole,
  requireIdList,
  requireIcon,
  requireColor,
} from '../validate.js';

const MAX_NAME = 120;

export function adminRoutes(store) {
  const router = express.Router();

  const adminOnly = (req) => {
    if (!req.user || req.user.role !== 'admin') throw forbidden('Действие доступно только администратору');
  };

  // ---------- Департаменты ----------
  router.get(
    '/departments',
    asyncHandler(async (req, res) => {
      res.json({ departments: listDepartments(store, { includeMembers: true }) });
    })
  );

  router.post(
    '/departments',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const body = req.body || {};
      const name = requireString(body.name, 'название', { max: MAX_NAME });
      const icon = requireIcon(body.icon);
      const color = requireColor(body.color);
      const existing = store.get('SELECT id FROM departments WHERE name = ?', name);
      if (existing) throw conflict('Департамент с таким названием уже существует', 'duplicate');
      const maxOrder = store.get('SELECT COALESCE(MAX(sort_order), -1) AS m FROM departments').m;
      const info = store.run(
        'INSERT INTO departments (name, icon, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
        name,
        icon,
        color,
        maxOrder + 1,
        nowIso()
      );
      const row = store.get('SELECT * FROM departments WHERE id = ?', Number(info.lastInsertRowid));
      res.status(201).json({ department: departmentDto(store, row) });
    })
  );

  router.patch(
    '/departments/:id',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const id = requireInt(req.params.id, 'id департамента');
      const row = store.get('SELECT * FROM departments WHERE id = ?', id);
      if (!row) throw notFound('Департамент не найден');
      const body = req.body || {};
      const name =
        body.name === undefined ? row.name : requireString(body.name, 'название', { max: MAX_NAME });
      const icon = body.icon === undefined ? row.icon : requireIcon(body.icon);
      const color = body.color === undefined ? row.color : requireColor(body.color);
      const sortOrder =
        body.sortOrder === undefined
          ? row.sort_order
          : requireInt(body.sortOrder, 'порядок сортировки', { min: 0, max: 10_000 });
      const clash = store.get('SELECT id FROM departments WHERE name = ? AND id <> ?', name, id);
      if (clash) throw conflict('Департамент с таким названием уже существует', 'duplicate');
      store.run(
        'UPDATE departments SET name = ?, icon = ?, color = ?, sort_order = ? WHERE id = ?',
        name,
        icon,
        color,
        sortOrder,
        id
      );
      res.json({ department: departmentDto(store, store.get('SELECT * FROM departments WHERE id = ?', id)) });
    })
  );

  router.put(
    '/departments/:id/members',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const id = requireInt(req.params.id, 'id департамента');
      const dept = store.get('SELECT * FROM departments WHERE id = ?', id);
      if (!dept) throw notFound('Департамент не найден');
      const userIds = requireIdList(req.body?.userIds ?? [], 'участники');
      for (const userId of userIds) {
        const user = store.get('SELECT id FROM users WHERE id = ?', userId);
        if (!user) throw badRequest(`Пользователь ${userId} не найден`);
      }
      store.transaction(() => {
        store.run('DELETE FROM memberships WHERE department_id = ?', id);
        for (const userId of userIds) {
          store.run('INSERT OR IGNORE INTO memberships (department_id, user_id) VALUES (?, ?)', id, userId);
        }
      });
      res.json({ department: departmentDto(store, dept) });
    })
  );

  router.delete(
    '/departments/:id',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const id = requireInt(req.params.id, 'id департамента');
      const dept = store.get('SELECT * FROM departments WHERE id = ?', id);
      if (!dept) throw notFound('Департамент не найден');
      const used = store.get('SELECT COUNT(*) AS n FROM events WHERE department_id = ?', id).n;
      if (used > 0) {
        throw conflict(
          `Нельзя удалить департамент: к нему привязано событий — ${used}. Сначала перенесите или удалите их.`,
          'department_in_use'
        );
      }
      store.run('DELETE FROM departments WHERE id = ?', id);
      res.json({ ok: true });
    })
  );

  // ---------- Пользователи ----------
  router.get(
    '/users',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const rows = store.all('SELECT * FROM users ORDER BY is_active DESC, display_name');
      res.json({ users: rows.map((row) => userDto(store, row)) });
    })
  );

  router.post(
    '/users',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const body = req.body || {};
      const login = requireLogin(body.login);
      const displayName = requireString(body.displayName, 'имя', { max: MAX_NAME });
      const password = requirePassword(body.password);
      const role = requireRole(body.role || 'user');
      const departmentIds = requireIdList(body.departmentIds ?? [], 'департаменты');
      for (const deptId of departmentIds) {
        if (!store.get('SELECT id FROM departments WHERE id = ?', deptId)) {
          throw badRequest('Департамент не найден');
        }
      }
      if (store.get('SELECT id FROM users WHERE login = ?', login)) {
        throw conflict('Пользователь с таким логином уже существует', 'duplicate');
      }
      const now = nowIso();
      const id = store.transaction(() => {
        const info = store.run(
          `INSERT INTO users (login, display_name, password_hash, role, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`,
          login,
          displayName,
          hashPassword(password),
          role,
          now,
          now
        );
        const userId = Number(info.lastInsertRowid);
        for (const deptId of departmentIds) {
          store.run('INSERT OR IGNORE INTO memberships (user_id, department_id) VALUES (?, ?)', userId, deptId);
        }
        return userId;
      });
      res.status(201).json({ user: userDto(store, store.get('SELECT * FROM users WHERE id = ?', id)) });
    })
  );

  router.patch(
    '/users/:id',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const id = requireInt(req.params.id, 'id пользователя');
      const row = store.get('SELECT * FROM users WHERE id = ?', id);
      if (!row) throw notFound('Пользователь не найден');
      const body = req.body || {};
      const displayName =
        body.displayName === undefined
          ? row.display_name
          : requireString(body.displayName, 'имя', { max: MAX_NAME });
      const role = body.role === undefined ? row.role : requireRole(body.role);
      const isActive =
        body.isActive === undefined ? Boolean(row.is_active) : Boolean(body.isActive);
      const password = body.password === undefined ? null : requirePassword(body.password);
      const departmentIds =
        body.departmentIds === undefined
          ? null
          : requireIdList(body.departmentIds, 'департаменты');

      if (row.id === req.user.id && !isActive) {
        throw conflict('Нельзя деактивировать собственную учётную запись');
      }
      if (row.role === 'admin' && (role !== 'admin' || !isActive)) {
        const otherAdmins = store.get(
          "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?",
          id
        ).n;
        if (otherAdmins === 0) {
          throw conflict('В системе должен остаться хотя бы один активный администратор');
        }
      }
      if (departmentIds) {
        for (const deptId of departmentIds) {
          if (!store.get('SELECT id FROM departments WHERE id = ?', deptId)) {
            throw badRequest('Департамент не найден');
          }
        }
      }

      store.transaction(() => {
        store.run(
          'UPDATE users SET display_name = ?, role = ?, is_active = ?, updated_at = ? WHERE id = ?',
          displayName,
          role,
          isActive ? 1 : 0,
          nowIso(),
          id
        );
        if (password) {
          store.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), id);
        }
        if (departmentIds) {
          store.run('DELETE FROM memberships WHERE user_id = ?', id);
          for (const deptId of departmentIds) {
            store.run('INSERT OR IGNORE INTO memberships (user_id, department_id) VALUES (?, ?)', id, deptId);
          }
        }
      });

      res.json({ user: userDto(store, store.get('SELECT * FROM users WHERE id = ?', id)) });
    })
  );

  // ---------- Праздники ----------
  router.get(
    '/holidays',
    asyncHandler(async (req, res) => {
      const { from, to } = req.query;
      if (from || to) {
        if (from) requireDate(from, 'дата начала');
        if (to) requireDate(to, 'дата окончания');
      }
      res.json({ holidays: listHolidays(store, from, to) });
    })
  );

  router.post(
    '/holidays',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const body = req.body || {};
      const date = requireDate(body.date, 'дата');
      const kind = body.kind === 'workday' ? 'workday' : 'holiday';
      const name = optionalString(body.name, 'название', { max: 200 }) || '';
      const existing = store.get('SELECT date FROM calendar_overrides WHERE date = ?', date);
      if (existing) throw conflict('Для этой даты уже задано исключение', 'duplicate');
      store.run('INSERT INTO calendar_overrides (date, kind, name) VALUES (?, ?, ?)', date, kind, name);
      res.status(201).json({ holiday: { date, kind, name } });
    })
  );

  router.delete(
    '/holidays/:date',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const date = requireDate(req.params.date, 'дата');
      const existing = store.get('SELECT date FROM calendar_overrides WHERE date = ?', date);
      if (!existing) throw notFound('Исключение не найдено');
      store.run('DELETE FROM calendar_overrides WHERE date = ?', date);
      res.json({ ok: true });
    })
  );

  // ---------- Настройки ----------
  router.get(
    '/settings',
    asyncHandler(async (req, res) => {
      res.json({ settings: settingsDto(store) });
    })
  );

  router.patch(
    '/settings',
    asyncHandler(async (req, res) => {
      adminOnly(req);
      const body = req.body || {};
      if (body.notificationsEnabled !== undefined) {
        store.run(
          "INSERT INTO settings (key, value) VALUES ('notifications_enabled', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
          body.notificationsEnabled ? 'true' : 'false'
        );
      }
      res.json({ settings: settingsDto(store) });
    })
  );

  return router;
}
