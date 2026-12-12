// Демонстрационные данные: пользователи и релизы вокруг текущей недели.
// Запуск: npm run seed:demo  (повторный запуск ничего не дублирует)
import { openDb, createDbStore } from './db.js';
import { hashPassword } from './auth.js';
import { nowIso, todayLocal, mondayOf, addDays, formatLocal, parseLocalDateTime } from './time.js';

const DEMO_PASSWORD = 'demo12345';

const DEMO_USERS = [
  { login: 'a.smirnov', name: 'Алексей Смирнов', dept: '1С' },
  { login: 'm.ivanova', name: 'Мария Иванова', dept: 'Пробирка' },
  { login: 'd.kuznetsov', name: 'Дмитрий Кузнецов', dept: 'Сеть', extra: ['Сисадмины'] },
  { login: 's.petrov', name: 'Сергей Петров', dept: 'Сисадмины' },
  { login: 'e.volkova', name: 'Елена Волкова', dept: 'Веб' },
  { login: 'i.fedorov', name: 'Игорь Фёдоров', dept: 'Сайт' },
  { login: 'o.nikolaeva', name: 'Ольга Николаева', dept: 'Информационная безопасность' },
  { login: 'p.morozov', name: 'Павел Морозов', dept: 'Отчеты' },
  { login: 't.lebedeva', name: 'Татьяна Лебедева', dept: 'BI' },
];

// offset — смещение дня от понедельника текущей недели
const DEMO_EVENTS = [
  {
    offset: -7, time: '11:00', duration: 60, dept: '1С',
    title: 'Обновление 1С:ERP до 3.2', impacts: ['Отчеты', 'BI'],
    notes: 'Плановое обновление контура ERP.',
  },
  {
    offset: -6, time: '15:00', duration: 120, dept: 'Отчеты',
    title: 'Пересборка витрин отчётности', impacts: ['BI'],
  },
  {
    offset: -3, time: '10:00', duration: 60, dept: 'Информационная безопасность',
    title: 'Обновление правил WAF', impacts: ['Сайт', 'Веб'],
  },
  {
    offset: 0, time: '10:00', duration: 60, dept: 'Сайт',
    title: 'Релиз сайта 5.14.0', impacts: ['Веб', 'Информационная безопасность'],
    notes: 'Новая главная страница и форма обратной связи.',
  },
  {
    offset: 1, time: '09:30', duration: 90, dept: 'Сеть',
    title: 'Патч сетевого ядра', impacts: ['Сисадмины', 'Информационная безопасность'],
  },
  {
    offset: 1, time: '15:00', duration: 60, dept: 'BI',
    title: 'Обновление BI-дашбордов продаж', impacts: ['Отчеты'],
  },
  {
    offset: 2, time: '12:00', duration: 60, dept: '1С',
    title: 'Релиз 1С:ЗУП 3.1.31', impacts: ['Отчеты'],
  },
  {
    offset: 2, time: '16:30', duration: 60, dept: 'Пробирка',
    title: 'Миграция базы лаборатории', impacts: ['1С', 'Отчеты'],
    notes: 'Требуется остановка приёма проб на 30 минут.',
  },
  {
    offset: 3, time: '20:00', duration: 180, dept: 'Сисадмины',
    title: 'Обновление гипервизоров', impacts: ['Сеть', 'Веб', 'Сайт', 'BI'],
    notes: 'Кластерный простой до 40 минут.',
  },
  {
    offset: 4, time: '16:00', duration: 60, dept: 'Веб',
    title: 'Релиз веб-приложения 2.8', impacts: ['Сайт'],
  },
  {
    offset: 7, time: '09:00', duration: 120, dept: 'Отчеты',
    title: 'Закрытие отчётного периода', impacts: ['1С', 'BI'],
  },
  {
    offset: 9, time: '10:00', duration: 90, dept: 'Информационная безопасность',
    title: 'Аудит доступов и пентест', impacts: ['Сисадмины', 'Сеть'],
  },
  {
    offset: 10, time: '14:00', duration: 60, dept: 'Пробирка',
    title: 'Релиз модуля «Пробирка» 4.2', impacts: ['Отчеты', 'BI'],
  },
];

function main() {
  const store = createDbStore(openDb());
  const depts = store.all('SELECT * FROM departments');
  const byName = new Map(depts.map((d) => [d.name, d]));
  const deptId = (name) => {
    const dept = byName.get(name);
    if (!dept) throw new Error(`Департамент «${name}» не найден`);
    return dept.id;
  };

  let usersCreated = 0;
  for (const u of DEMO_USERS) {
    if (store.get('SELECT id FROM users WHERE login = ?', u.login)) continue;
    const now = nowIso();
    const info = store.run(
      `INSERT INTO users (login, display_name, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 'user', 1, ?, ?)`,
      u.login,
      u.name,
      hashPassword(DEMO_PASSWORD),
      now,
      now
    );
    const userId = Number(info.lastInsertRowid);
    for (const deptName of [u.dept, ...(u.extra || [])]) {
      store.run(
        'INSERT OR IGNORE INTO memberships (user_id, department_id) VALUES (?, ?)',
        userId,
        deptId(deptName)
      );
    }
    usersCreated += 1;
  }

  const eventCount = store.get('SELECT COUNT(*) AS n FROM events').n;
  let eventsCreated = 0;
  if (eventCount === 0) {
    const monday = mondayOf(todayLocal());
    const creatorByDept = new Map();
    for (const row of store.all(
      `SELECT u.id, m.department_id FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE u.role = 'user' ORDER BY u.id`
    )) {
      if (!creatorByDept.has(row.department_id)) creatorByDept.set(row.department_id, row.id);
    }

    for (const ev of DEMO_EVENTS) {
      const date = addDays(monday, ev.offset);
      const startAt = formatLocal(parseLocalDateTime(date, ev.time));
      const ownerDept = deptId(ev.dept);
      const now = nowIso();
      const createdBy = creatorByDept.get(ownerDept) || null;
      const info = store.run(
        `INSERT INTO events
           (title, department_id, start_at, duration_minutes, project_url, notes,
            created_by, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ev.title,
        ownerDept,
        startAt,
        ev.duration,
        `http://focalboard.local/board/releases/card/${ev.offset + 20}`,
        ev.notes || null,
        createdBy,
        createdBy,
        now,
        now
      );
      const eventId = Number(info.lastInsertRowid);
      for (const impactName of ev.impacts || []) {
        const impactId = deptId(impactName);
        if (impactId === ownerDept) continue;
        store.run(
          'INSERT OR IGNORE INTO event_impacts (event_id, department_id) VALUES (?, ?)',
          eventId,
          impactId
        );
      }
      eventsCreated += 1;
    }
  }

  console.log(`Пользователей добавлено: ${usersCreated}`);
  console.log(`Событий добавлено: ${eventsCreated}`);
  console.log(`Демо-логины (пароль ${DEMO_PASSWORD}): ${DEMO_USERS.map((u) => u.login).join(', ')}`);
  console.log('Администратор: admin — пароль задан при первом запуске сервера.');
}

main();
