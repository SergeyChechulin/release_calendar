// DTO и проверки прав доступа.
export const deptRef = (row) => ({
  id: row.id,
  name: row.name,
  icon: row.icon,
  color: row.color,
});

export function isMemberOf(store, userId, departmentId) {
  const row = store.get(
    'SELECT 1 AS ok FROM memberships WHERE user_id = ? AND department_id = ?',
    userId,
    departmentId
  );
  return Boolean(row);
}

export function userDepartments(store, userId) {
  return store.all(
    `SELECT d.* FROM memberships m JOIN departments d ON d.id = m.department_id
     WHERE m.user_id = ? ORDER BY d.sort_order, d.name`,
    userId
  );
}

export function userDto(store, userRow) {
  if (!userRow) return null;
  return {
    id: userRow.id,
    login: userRow.login,
    displayName: userRow.display_name,
    role: userRow.role,
    isActive: Boolean(userRow.is_active),
    authSource: userRow.auth_source,
    departments: userDepartments(store, userRow.id).map(deptRef),
  };
}

export function departmentDto(store, row, { includeMembers = true } = {}) {
  const dto = {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    sortOrder: row.sort_order,
  };
  if (includeMembers) {
    dto.members = store
      .all(
        `SELECT u.id, u.login, u.display_name, u.is_active FROM memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.department_id = ? ORDER BY u.display_name`,
        row.id
      )
      .map((u) => ({
        id: u.id,
        login: u.login,
        displayName: u.display_name,
        isActive: Boolean(u.is_active),
      }));
  }
  return dto;
}

export function eventImpacts(store, eventId) {
  return store
    .all(
      `SELECT d.* FROM event_impacts i JOIN departments d ON d.id = i.department_id
       WHERE i.event_id = ? ORDER BY d.sort_order, d.name`,
      eventId
    )
    .map(deptRef);
}

export function canEditEvent(store, user, eventRow) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return isMemberOf(store, user.id, eventRow.department_id);
}

export function eventDto(store, row, user) {
  const dept = store.get('SELECT * FROM departments WHERE id = ?', row.department_id);
  const creator = row.created_by
    ? store.get('SELECT display_name FROM users WHERE id = ?', row.created_by)
    : null;
  return {
    id: row.id,
    title: row.title,
    startAt: row.start_at,
    durationMinutes: row.duration_minutes,
    projectUrl: row.project_url || null,
    notes: row.notes || null,
    department: deptRef(dept),
    impacts: eventImpacts(store, row.id),
    createdBy: creator ? creator.display_name : null,
    updatedAt: row.updated_at,
    canEdit: canEditEvent(store, user, row),
  };
}

export function listDepartments(store, options) {
  return store
    .all('SELECT * FROM departments ORDER BY sort_order, name')
    .map((row) => departmentDto(store, row, options));
}

export function settingsDto(store) {
  const rows = store.all('SELECT key, value FROM settings');
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    timezone: map.timezone || 'Europe/Moscow',
    notificationsEnabled: map.notifications_enabled === 'true',
  };
}

export function holidayDto(row) {
  return { date: row.date, kind: row.kind, name: row.name };
}

export function listHolidays(store, from, to) {
  const rows = from && to
    ? store.all(
        'SELECT * FROM calendar_overrides WHERE date >= ? AND date <= ? ORDER BY date',
        from,
        to
      )
    : store.all('SELECT * FROM calendar_overrides ORDER BY date');
  return rows.map(holidayDto);
}
