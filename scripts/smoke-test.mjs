// Сквозной проверочный сценарий API на отдельной временной базе.
// Запуск: npm run smoke  (нужен свободный порт 4100)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const PORT = 4200 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
const DB_FILE = `/tmp/rc-smoke-${Date.now()}.db`;
const ADMIN_PASSWORD = 'admin12345';

const cleanups = [];
let failures = 0;

function session() {
  return { cookie: '' };
}

async function call(sess, method, path, body, expected = 200) {
  const headers = { 'Content-Type': 'application/json' };
  if (sess.cookie) headers.Cookie = sess.cookie;
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookies = res.headers.getSetCookie?.() ?? [];
  for (const raw of setCookies) {
    const first = raw.split(';')[0];
    if (first.startsWith('rc_session=')) {
      sess.cookie = first.endsWith('=') ? '' : first;
    }
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (res.status !== expected) {
    throw new Error(
      `${method} ${path} → ${res.status}, ожидалось ${expected}: ${JSON.stringify(data)}`
    );
  }
  return data;
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.message}`);
  }
}

async function waitForServer(child) {
  const started = Date.now();
  let buffer = '';
  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });
  while (Date.now() - started < 15_000) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      /* ещё не поднялся */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Сервер не запустился:\n${buffer}`);
}

const child = spawn(process.execPath, ['server/src/index.js'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(PORT),
    HOST: '127.0.0.1',
    DB_FILE,
    ADMIN_PASSWORD,
    DATA_DIR: '/tmp',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  await waitForServer(child);

  const admin = session();
  const tester = session();

  await test('без авторизации bootstrap возвращает 401', async () => {
    await call(session(), 'GET', '/bootstrap', undefined, 401);
  });

  await test('администратор входит по логину и паролю', async () => {
    const res = await call(admin, 'POST', '/auth/login', {
      login: 'admin',
      password: ADMIN_PASSWORD,
    });
    assert.equal(res.user.role, 'admin');
  });

  await test('неверный пароль отклоняется', async () => {
    await call(session(), 'POST', '/auth/login', { login: 'admin', password: 'nope' }, 401);
  });

  let deptId = null;
  await test('в системе 9 предустановленных департаментов', async () => {
    const res = await call(admin, 'GET', '/bootstrap');
    assert.equal(res.departments.length, 9);
    assert.ok(res.holidays.length >= 20);
    assert.equal(res.settings.timezone, 'Europe/Moscow');
  });

  await test('администратор создаёт департамент со значком и цветом', async () => {
    const res = await call(admin, 'POST', '/departments', {
      name: 'Тестовый департамент',
      icon: 'cloud',
      color: '#0e7490',
    }, 201);
    deptId = res.department.id;
    assert.equal(res.department.icon, 'cloud');
  });

  await test('департамент переименовывается', async () => {
    const res = await call(admin, 'PATCH', `/departments/${deptId}`, { name: 'Тестовый отдел' });
    assert.equal(res.department.name, 'Тестовый отдел');
  });

  await test('некорректный цвет отклоняется', async () => {
    await call(admin, 'PATCH', `/departments/${deptId}`, { color: 'red' }, 400);
  });

  let testerId = null;
  await test('администратор создаёт пользователя и добавляет его в департамент', async () => {
    const res = await call(admin, 'POST', '/users', {
      login: 'tester',
      displayName: 'Тестовый Пользователь',
      password: 'tester12345',
      role: 'user',
      departmentIds: [deptId],
    }, 201);
    testerId = res.user.id;
    assert.equal(res.user.departments[0].id, deptId);
  });

  await test('пользователь входит и видит свои департаменты', async () => {
    const res = await call(tester, 'POST', '/auth/login', {
      login: 'tester',
      password: 'tester12345',
    });
    assert.equal(res.user.displayName, 'Тестовый Пользователь');
    assert.equal(res.user.departments.length, 1);
  });

  await test('пользователь не видит список пользователей', async () => {
    await call(tester, 'GET', '/users', undefined, 403);
  });

  // Дата для тестовых событий — понедельник текущей недели.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
  const monday = (() => {
    const [y, m, d] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = (dt.getUTCDay() + 6) % 7;
    dt.setUTCDate(dt.getUTCDate() - dow);
    return dt.toISOString().slice(0, 10);
  })();

  let ownEventId = null;
  await test('пользователь создаёт событие в своём департаменте', async () => {
    const res = await call(tester, 'POST', '/events', {
      title: 'Тестовый релиз',
      departmentId: deptId,
      startDate: monday,
      startTime: '10:00',
      durationMinutes: 60,
      projectUrl: 'http://focalboard.local/card/1',
      notes: '',
      impactDepartmentIds: [],
    }, 201);
    ownEventId = res.event.id;
    assert.equal(res.event.startAt, `${monday}T10:00:00+03:00`);
    assert.equal(res.event.canEdit, true);
  });

  await test('пользователь не может создать событие в чужом департаменте', async () => {
    const res = await call(admin, 'GET', '/bootstrap');
    const foreign = res.departments.find((d) => d.id !== deptId);
    await call(
      tester,
      'POST',
      '/events',
      {
        title: 'Чужое событие',
        departmentId: foreign.id,
        startDate: monday,
        startTime: '11:00',
        durationMinutes: 60,
        projectUrl: '',
        notes: '',
        impactDepartmentIds: [],
      },
      403
    );
  });

  await test('пользователь переносит своё событие на другой день', async () => {
    const target = `${monday.slice(0, 8)}${String(Number(monday.slice(8, 10)) + 2).padStart(2, '0')}`;
    const res = await call(tester, 'POST', `/events/${ownEventId}/move`, {
      date: target,
      startTime: '14:30',
    });
    assert.equal(res.event.startAt, `${target}T14:30:00+03:00`);
    assert.equal(res.event.durationMinutes, 60);
  });

  await test('пользователь редактирует своё событие и влияние', async () => {
    const bootstrap = await call(admin, 'GET', '/bootstrap');
    const other = bootstrap.departments.find((d) => d.id !== deptId);
    const res = await call(tester, 'PATCH', `/events/${ownEventId}`, {
      title: 'Тестовый релиз (обновлён)',
      departmentId: deptId,
      startDate: monday,
      startTime: '12:00',
      durationMinutes: 90,
      projectUrl: 'http://focalboard.local/card/1',
      notes: 'проверка',
      impactDepartmentIds: [other.id],
    });
    assert.equal(res.event.durationMinutes, 90);
    assert.equal(res.event.impacts[0].id, other.id);
  });

  let foreignEventId = null;
  await test('администратор создаёт событие в чужом департаменте', async () => {
    const bootstrap = await call(admin, 'GET', '/bootstrap');
    const foreign = bootstrap.departments.find((d) => d.id !== deptId);
    const res = await call(admin, 'POST', '/events', {
      title: 'Событие другого департамента',
      departmentId: foreign.id,
      startDate: monday,
      startTime: '09:00',
      durationMinutes: 30,
      projectUrl: '',
      notes: '',
      impactDepartmentIds: [deptId],
    }, 201);
    foreignEventId = res.event.id;
    assert.equal(res.event.canEdit, true);
  });

  await test('пользователь не может перенести чужое событие', async () => {
    await call(tester, 'POST', `/events/${foreignEventId}/move`, { date: monday }, 403);
  });

  await test('пользователь не может удалить чужое событие', async () => {
    await call(tester, 'DELETE', `/events/${foreignEventId}`, undefined, 403);
  });

  await test('администратор переносит любое событие', async () => {
    const res = await call(admin, 'POST', `/events/${foreignEventId}/move`, {
      date: monday,
      startTime: '18:15',
    });
    assert.equal(res.event.startAt, `${monday}T18:15:00+03:00`);
  });

  await test('проверка пересечений находит влияющее событие', async () => {
    const res = await call(tester, 'POST', '/events/conflicts', {
      departmentId: deptId,
      startDate: monday,
      startTime: '18:30',
      durationMinutes: 30,
    });
    assert.ok(
      res.conflicts.some((e) => e.id === foreignEventId),
      'ожидалось событие 18:15–18:45, влияющее на департамент'
    );
  });

  await test('проверка пересечений не находит событие без влияния на департамент', async () => {
    const res = await call(tester, 'POST', '/events/conflicts', {
      departmentId: deptId,
      startDate: monday,
      startTime: '12:30',
      durationMinutes: 30,
    });
    assert.equal(res.conflicts.length, 0);
  });

  await test('проверка пересечений не срабатывает при непересекающемся времени', async () => {
    const res = await call(tester, 'POST', '/events/conflicts', {
      departmentId: deptId,
      startDate: monday,
      startTime: '18:45',
      durationMinutes: 30,
    });
    assert.equal(res.conflicts.length, 0);
  });

  await test('проверка пересечений учитывает влияние на другой департамент', async () => {
    const bootstrap = await call(admin, 'GET', '/bootstrap');
    const other = bootstrap.departments.find((d) => d.id !== deptId);
    const res = await call(admin, 'POST', '/events/conflicts', {
      departmentId: other.id,
      startDate: monday,
      startTime: '12:30',
      durationMinutes: 30,
    });
    assert.ok(res.conflicts.some((e) => e.id === ownEventId));
  });

  await test('проверка пересечений доступна только авторизованным', async () => {
    await call(
      session(),
      'POST',
      '/events/conflicts',
      {
        departmentId: deptId,
        startDate: monday,
        startTime: '18:30',
        durationMinutes: 30,
      },
      401
    );
  });

  await test('проверка пересечений при правке исключает само событие', async () => {
    const bootstrap = await call(admin, 'GET', '/bootstrap');
    const other = bootstrap.departments.find((d) => d.id !== deptId);
    const without = await call(admin, 'POST', '/events/conflicts', {
      departmentId: other.id,
      startDate: monday,
      startTime: '12:30',
      durationMinutes: 30,
    });
    assert.ok(without.conflicts.some((e) => e.id === ownEventId));
    const res = await call(admin, 'POST', '/events/conflicts', {
      departmentId: other.id,
      startDate: monday,
      startTime: '12:30',
      durationMinutes: 30,
      excludeEventId: ownEventId,
    });
    assert.equal(res.conflicts.length, 0);
  });

  await test('проверка пересечений при переносе находит влияющее событие', async () => {
    const res = await call(tester, 'POST', '/events/conflicts', {
      departmentId: deptId,
      startDate: monday,
      startTime: '18:30',
      durationMinutes: 30,
      excludeEventId: ownEventId,
    });
    assert.ok(res.conflicts.some((e) => e.id === foreignEventId));
  });

  await test('пользователь не может перенести событие на время влияющего события', async () => {
    await call(
      tester,
      'POST',
      `/events/${ownEventId}/move`,
      { date: monday, startTime: '18:30' },
      403
    );
    const res = await call(admin, 'GET', `/events?from=${monday}&to=${monday}`);
    const ev = res.events.find((e) => e.id === ownEventId);
    assert.equal(ev.startAt, `${monday}T12:00:00+03:00`);
  });

  await test('администратор может перенести событие на время влияющего события', async () => {
    const res = await call(admin, 'POST', `/events/${ownEventId}/move`, {
      date: monday,
      startTime: '18:30',
    });
    assert.equal(res.event.startAt, `${monday}T18:30:00+03:00`);
    // Возвращаем исходное время, чтобы не влиять на дальнейшие проверки.
    await call(admin, 'POST', `/events/${ownEventId}/move`, {
      date: monday,
      startTime: '12:00',
    });
  });

  await test('пользователь не может создать событие с пересечением', async () => {
    await call(
      tester,
      'POST',
      '/events',
      {
        title: 'Конфликтное создание',
        departmentId: deptId,
        startDate: monday,
        startTime: '18:30',
        durationMinutes: 30,
        projectUrl: '',
        notes: '',
        impactDepartmentIds: [],
      },
      403
    );
    const list = await call(admin, 'GET', `/events?from=${monday}&to=${monday}`);
    assert.ok(!list.events.some((e) => e.title === 'Конфликтное создание'));
  });

  await test('администратор может создать событие с пересечением', async () => {
    const res = await call(
      admin,
      'POST',
      '/events',
      {
        title: 'Конфликтное создание (админ)',
        departmentId: deptId,
        startDate: monday,
        startTime: '18:30',
        durationMinutes: 30,
        projectUrl: '',
        notes: '',
        impactDepartmentIds: [],
      },
      201
    );
    await call(admin, 'DELETE', `/events/${res.event.id}`);
  });

  await test('пользователь не может сохранить изменение времени в конфликт', async () => {
    const bootstrap = await call(admin, 'GET', '/bootstrap');
    const other = bootstrap.departments.find((d) => d.id !== deptId);
    await call(
      tester,
      'PATCH',
      `/events/${ownEventId}`,
      {
        title: 'Тестовый релиз (обновлён)',
        departmentId: deptId,
        startDate: monday,
        startTime: '18:30',
        durationMinutes: 90,
        projectUrl: 'http://focalboard.local/card/1',
        notes: 'проверка',
        impactDepartmentIds: [other.id],
      },
      403
    );
    const res = await call(admin, 'GET', `/events?from=${monday}&to=${monday}`);
    const ev = res.events.find((e) => e.id === ownEventId);
    assert.equal(ev.startAt, `${monday}T12:00:00+03:00`);
  });

  await test('администратор может сохранить изменение времени в конфликт', async () => {
    const bootstrap = await call(admin, 'GET', '/bootstrap');
    const other = bootstrap.departments.find((d) => d.id !== deptId);
    const payload = {
      title: 'Тестовый релиз (обновлён)',
      departmentId: deptId,
      startDate: monday,
      startTime: '18:30',
      durationMinutes: 90,
      projectUrl: 'http://focalboard.local/card/1',
      notes: 'проверка',
      impactDepartmentIds: [other.id],
    };
    const res = await call(admin, 'PATCH', `/events/${ownEventId}`, payload);
    assert.equal(res.event.startAt, `${monday}T18:30:00+03:00`);
    await call(admin, 'PATCH', `/events/${ownEventId}`, { ...payload, startTime: '12:00' });
  });

  await test('поиск находит событие по названию без учёта регистра', async () => {
    const res = await call(
      tester,
      'GET',
      `/events/search?q=${encodeURIComponent('ТЕСТОВЫЙ РЕЛИЗ')}`
    );
    assert.ok(res.events.some((e) => e.id === ownEventId));
  });

  await test('поиск находит событие по ссылке и комментарию', async () => {
    const byUrl = await call(
      tester,
      'GET',
      `/events/search?q=${encodeURIComponent('focalboard.local/card/1')}`
    );
    assert.ok(byUrl.events.some((e) => e.id === ownEventId));
    const byNotes = await call(
      tester,
      'GET',
      `/events/search?q=${encodeURIComponent('ПРОВЕРКА')}`
    );
    assert.ok(byNotes.events.some((e) => e.id === ownEventId));
  });

  await test('поиск возвращает пустой результат при отсутствии совпадений', async () => {
    const none = await call(
      tester,
      'GET',
      `/events/search?q=${encodeURIComponent('нет-такого-события')}`
    );
    assert.equal(none.events.length, 0);
    const empty = await call(tester, 'GET', '/events/search?q=');
    assert.equal(empty.events.length, 0);
  });

  await test('поиск доступен только авторизованным', async () => {
    await call(session(), 'GET', '/events/search?q=test', undefined, 401);
  });

  await test('событие видно в диапазоне календаря', async () => {
    const res = await call(admin, 'GET', `/events?from=${monday}&to=${monday}`);
    assert.ok(res.events.some((e) => e.id === ownEventId));
  });

  await test('нельзя удалить департамент с событиями', async () => {
    await call(admin, 'DELETE', `/departments/${deptId}`, undefined, 409);
  });

  await test('нельзя понизить последнего администратора', async () => {
    await call(admin, 'PATCH', '/users/1', { role: 'user' }, 409);
  });

  await test('администратор добавляет и удаляет праздник', async () => {
    await call(admin, 'POST', '/holidays', {
      date: '2027-12-30',
      kind: 'holiday',
      name: 'Новогодний перенос',
    }, 201);
    const list = await call(admin, 'GET', '/holidays?from=2027-12-01&to=2027-12-31');
    assert.ok(list.holidays.some((h) => h.date === '2027-12-30'));
    await call(admin, 'DELETE', '/holidays/2027-12-30');
  });

  await test('пользователь не управляет праздниками', async () => {
    await call(tester, 'POST', '/holidays', { date: '2027-01-11', kind: 'holiday' }, 403);
  });

  await test('выход из системы закрывает сессию', async () => {
    await call(tester, 'POST', '/auth/logout');
    await call(tester, 'GET', '/bootstrap', undefined, 401);
  });

  await test('пользователь удаляет своё событие, администратор убирает тестовые данные', async () => {
    await call(admin, 'DELETE', `/events/${ownEventId}`);
    await call(admin, 'DELETE', `/events/${foreignEventId}`);
    await call(admin, 'PATCH', `/users/${testerId}`, { isActive: false });
    await call(admin, 'DELETE', `/departments/${deptId}`);
  });
} finally {
  child.kill();
  for (const file of [DB_FILE, `${DB_FILE}-shm`, `${DB_FILE}-wal`]) {
    try {
      fs.unlinkSync(file);
    } catch {
      /* нет файла */
    }
  }
}

console.log('');
if (failures > 0) {
  console.error(`Провалено проверок: ${failures}`);
  process.exit(1);
}
console.log('Все проверки пройдены.');
