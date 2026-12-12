import { useEffect, useMemo, useState } from 'react';
import { Icon, DEPT_ICONS, withAlpha } from './Icons';
import {
  Avatar,
  ConfirmDialog,
  DeptBadge,
  EmptyState,
  Field,
  Modal,
  useToast,
} from './ui';
import { api, ApiError } from '../lib/api';
import {
  humanDate,
  monthNom,
  partsOf,
  weekdayIndex,
  WEEKDAYS_SHORT,
  yearOf,
} from '../lib/dates';
import type { AppSettings, Department, Holiday, User } from '../types';

type Tab = 'departments' | 'users' | 'holidays' | 'settings';

const COLOR_PALETTE = [
  '#b45309',
  '#0f766e',
  '#0369a1',
  '#6d28d9',
  '#15803d',
  '#1d4ed8',
  '#b91c1c',
  '#c2410c',
  '#a21caf',
  '#0e7490',
  '#4d7c0f',
  '#be123c',
];

interface Props {
  user: User;
  departments: Department[];
  settings: AppSettings;
  onRefresh: () => Promise<void>;
  onUnauthorized: () => void;
}

export function AdminPage({ user, departments, settings, onRefresh, onUnauthorized }: Props) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('departments');
  const [users, setUsers] = useState<User[] | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [deptModal, setDeptModal] = useState<{ mode: 'create' } | { mode: 'edit'; dept: Department } | null>(
    null
  );
  const [userModal, setUserModal] = useState<{ mode: 'create' } | { mode: 'edit'; user: User } | null>(
    null
  );
  const [confirm, setConfirm] = useState<
    { kind: 'dept'; dept: Department } | { kind: 'holiday'; holiday: Holiday } | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadUsers = async () => {
    try {
      const res = await api.users();
      setUsers(res.users);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      toast('error', err instanceof Error ? err.message : 'Не удалось загрузить пользователей');
    }
  };

  const loadHolidays = async () => {
    try {
      const res = await api.holidays();
      setHolidays(res.holidays);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      toast('error', err instanceof Error ? err.message : 'Не удалось загрузить календарь');
    }
  };

  useEffect(() => {
    loadUsers();
    loadHolidays();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshAll = async () => {
    await onRefresh();
    await loadUsers();
    await loadHolidays();
  };

  const removeDepartment = async (dept: Department) => {
    if (!confirmBusy) setConfirmBusy(true);
    try {
      await api.deleteDepartment(dept.id);
      toast('success', `Департамент «${dept.name}» удалён`);
      setConfirm(null);
      await refreshAll();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Не удалось удалить департамент');
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const removeHoliday = async (holiday: Holiday) => {
    setConfirmBusy(true);
    try {
      await api.deleteHoliday(holiday.date);
      toast('success', 'Исключение удалено');
      setConfirm(null);
      await loadHolidays();
    } catch (err) {
      toast('error', err instanceof Error ? err.message : 'Не удалось удалить исключение');
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'departments', label: 'Департаменты', icon: 'building' },
    { id: 'users', label: 'Пользователи', icon: 'users' },
    { id: 'holidays', label: 'Календарь', icon: 'calendar' },
    { id: 'settings', label: 'Настройки', icon: 'sliders' },
  ];

  return (
    <div className="admin-page">
      <div className="page-head">
        <div>
          <h1>Администрирование</h1>
          <p>Департаменты, пользователи, производственный календарь и настройки системы.</p>
        </div>
      </div>

      <div className="admin-layout">
        <nav className="admin-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`admin-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <Icon name={t.icon} size={17} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        <div className="admin-content">
          {tab === 'departments' && (
            <section className="card panel">
              <div className="panel-head">
                <div>
                  <h2>Департаменты</h2>
                  <p>
                    Значок и цвет используются в календаре и в фильтрах. Состав участников
                    определяет, кто может создавать и переносить события департамента.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setDeptModal({ mode: 'create' })}
                >
                  <Icon name="plus" size={16} />
                  Добавить
                </button>
              </div>

              <div className="dept-grid">
                {departments.map((dept) => (
                  <article className="dept-card" key={dept.id}>
                    <div className="dept-card-head">
                      <span
                        className="dept-logo"
                        style={{ background: withAlpha(dept.color, 0.14), color: dept.color }}
                      >
                        <Icon name={dept.icon} size={22} strokeWidth={2} />
                      </span>
                      <div className="dept-card-title">
                        <h3>{dept.name}</h3>
                        <span>
                          {dept.members.length === 0
                            ? 'нет участников'
                            : `${dept.members.length} ${plural(
                                dept.members.length,
                                'участник',
                                'участника',
                                'участников'
                              )}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Редактировать департамент"
                        onClick={() => setDeptModal({ mode: 'edit', dept })}
                      >
                        <Icon name="pencil" size={16} />
                      </button>
                    </div>
                    <div className="member-list">
                      {dept.members.slice(0, 5).map((m) => (
                        <span className="member-pill" key={m.id}>
                          <Avatar name={m.displayName} size={20} tone={dept.color} />
                          <span>{m.displayName}</span>
                        </span>
                      ))}
                      {dept.members.length > 5 && (
                        <span className="member-more">+{dept.members.length - 5}</span>
                      )}
                      {dept.members.length === 0 && (
                        <span className="muted">Добавьте участников в карточке департамента</span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {tab === 'users' && (
            <section className="card panel">
              <div className="panel-head">
                <div>
                  <h2>Пользователи</h2>
                  <p>Локальные учётные записи. Подключение Active Directory появится позже.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setUserModal({ mode: 'create' })}
                >
                  <Icon name="plus" size={16} />
                  Добавить
                </button>
              </div>

              {users === null ? (
                <div className="loading-strip">
                  <span className="spinner" />
                  Загружаем пользователей…
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Пользователь</th>
                        <th>Роль</th>
                        <th>Департаменты</th>
                        <th>Статус</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <tr key={u.id} className={u.isActive ? '' : 'row-inactive'}>
                          <td>
                            <div className="user-cell">
                              <Avatar
                                name={u.displayName}
                                size={32}
                                tone={u.departments[0]?.color}
                              />
                              <div>
                                <div className="user-cell-name">{u.displayName}</div>
                                <div className="user-cell-login">{u.login}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className={`badge ${u.role === 'admin' ? 'badge-accent' : 'badge-neutral'}`}>
                              {u.role === 'admin' ? 'Администратор' : 'Пользователь'}
                            </span>
                          </td>
                          <td>
                            <div className="table-depts">
                              {u.departments.length === 0 && <span className="muted">—</span>}
                              {u.departments.map((d) => (
                                <DeptBadge key={d.id} dept={d} size={20} />
                              ))}
                            </div>
                          </td>
                          <td>
                            <span className={`status ${u.isActive ? 'status-on' : 'status-off'}`}>
                              {u.isActive ? 'Активен' : 'Отключён'}
                            </span>
                          </td>
                          <td className="cell-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => setUserModal({ mode: 'edit', user: u })}
                            >
                              <Icon name="pencil" size={14} />
                              Изменить
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === 'holidays' && (
            <HolidaysPanel
              holidays={holidays}
              onChanged={loadHolidays}
              onDelete={(h) => setConfirm({ kind: 'holiday', holiday: h })}
              onUnauthorized={onUnauthorized}
            />
          )}

          {tab === 'settings' && <SettingsPanel settings={settings} user={user} />}
        </div>
      </div>

      {deptModal && (
        <DepartmentModal
          mode={deptModal.mode}
          dept={deptModal.mode === 'edit' ? deptModal.dept : undefined}
          users={users ?? []}
          onClose={() => setDeptModal(null)}
          onSaved={async () => {
            setDeptModal(null);
            await refreshAll();
          }}
          onRequestDelete={(dept) => {
            setDeptModal(null);
            setConfirm({ kind: 'dept', dept });
          }}
        />
      )}

      {userModal && (
        <UserModal
          mode={userModal.mode}
          target={userModal.mode === 'edit' ? userModal.user : undefined}
          departments={departments}
          onClose={() => setUserModal(null)}
          onSaved={async () => {
            setUserModal(null);
            await refreshAll();
          }}
        />
      )}

      {confirm?.kind === 'dept' && (
        <ConfirmDialog
          title="Удалить департамент?"
          message={
            <>
              Департамент «{confirm.dept.name}» будет удалён. Если к нему привязаны события,
              удаление будет отклонено — сначала перенесите события в другой департамент.
            </>
          }
          busy={confirmBusy}
          onConfirm={() => removeDepartment(confirm.dept)}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === 'holiday' && (
        <ConfirmDialog
          title="Удалить исключение?"
          message={
            <>
              {humanDate(confirm.holiday.date)} снова станет обычным днём недели (выходным или
              рабочим по календарю).
            </>
          }
          confirmLabel="Удалить"
          busy={confirmBusy}
          onConfirm={() => removeHoliday(confirm.holiday)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function DepartmentModal({
  mode,
  dept,
  users,
  onClose,
  onSaved,
  onRequestDelete,
}: {
  mode: 'create' | 'edit';
  dept?: Department;
  users: User[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onRequestDelete: (dept: Department) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(dept?.name ?? '');
  const [icon, setIcon] = useState(dept?.icon ?? 'database');
  const [color, setColor] = useState(dept?.color ?? COLOR_PALETTE[0]);
  const [memberIds, setMemberIds] = useState<Set<number>>(
    () => new Set((dept?.members ?? []).map((m) => m.id))
  );
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users
      .filter((u) => u.isActive || memberIds.has(u.id))
      .filter(
        (u) =>
          !q ||
          u.displayName.toLowerCase().includes(q) ||
          u.login.toLowerCase().includes(q)
      );
  }, [users, search, memberIds]);

  const toggleMember = (id: number) => {
    setMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setError(null);
    if (!name.trim()) {
      setError('Укажите название департамента');
      return;
    }
    setBusy(true);
    try {
      const payload = { name: name.trim(), icon, color };
      const saved =
        mode === 'create'
          ? await api.createDepartment(payload)
          : await api.updateDepartment(dept!.id, payload);
      await api.setDepartmentMembers(saved.department.id, [...memberIds]);
      toast('success', mode === 'create' ? 'Департамент создан' : 'Департамент обновлён');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить департамент');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={mode === 'create' ? 'Новый департамент' : 'Департамент'}
      subtitle={mode === 'create' ? 'Значок и цвет будут видны в календаре' : name}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {mode === 'edit' && dept && (
            <button
              type="button"
              className="btn btn-ghost btn-danger-text"
              onClick={() => onRequestDelete(dept)}
              disabled={busy}
            >
              <Icon name="trash" size={16} />
              Удалить
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="form-row form-row-2">
          <Field label="Название" required>
            <input
              className="input"
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Информационная безопасность"
            />
          </Field>
          <Field label="Цвет департамента" hint="Используется для плашек и значков">
            <div className="color-row">
              {COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch ${color.toLowerCase() === c ? 'is-active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label={`Цвет ${c}`}
                />
              ))}
              <input
                type="color"
                className="color-input"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                title="Свой цвет"
              />
            </div>
          </Field>
        </div>

        <Field label="Значок">
          <div className="icon-grid">
            {DEPT_ICONS.map((name) => (
              <button
                key={name}
                type="button"
                className={`icon-choice ${icon === name ? 'is-active' : ''}`}
                style={
                  icon === name
                    ? { background: withAlpha(color, 0.16), color, borderColor: color }
                    : undefined
                }
                onClick={() => setIcon(name)}
                title={name}
                aria-label={name}
              >
                <Icon name={name} size={20} />
              </button>
            ))}
          </div>
        </Field>

        <Field
          label="Состав участников"
          hint="Участники могут создавать, переносить и редактировать события департамента"
        >
          <div className="member-picker">
            <div className="member-search">
              <Icon name="search" size={16} />
              <input
                className="input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по имени или логину"
              />
            </div>
            <div className="member-options">
              {activeUsers.map((u) => {
                const checked = memberIds.has(u.id);
                return (
                  <label key={u.id} className={`member-option ${checked ? 'is-checked' : ''}`}>
                    <input type="checkbox" checked={checked} onChange={() => toggleMember(u.id)} />
                    <Avatar name={u.displayName} size={26} tone={u.departments[0]?.color} />
                    <span className="member-option-name">{u.displayName}</span>
                    <span className="member-option-login">{u.login}</span>
                  </label>
                );
              })}
              {activeUsers.length === 0 && <p className="muted">Никого не найдено</p>}
            </div>
            <div className="member-picker-foot">
              Выбрано: {memberIds.size}
              {memberIds.size > 0 && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setMemberIds(new Set())}
                >
                  очистить
                </button>
              )}
            </div>
          </div>
        </Field>

        {error && (
          <div className="form-error" role="alert">
            <Icon name="alert-triangle" size={16} />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

function UserModal({
  mode,
  target,
  departments,
  onClose,
  onSaved,
}: {
  mode: 'create' | 'edit';
  target?: User;
  departments: Department[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const [login, setLogin] = useState(target?.login ?? '');
  const [displayName, setDisplayName] = useState(target?.displayName ?? '');
  const [role, setRole] = useState<'admin' | 'user'>(target?.role ?? 'user');
  const [isActive, setIsActive] = useState(target?.isActive ?? true);
  const [password, setPassword] = useState('');
  const [deptIds, setDeptIds] = useState<Set<number>>(
    () => new Set((target?.departments ?? []).map((d) => d.id))
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleDept = (id: number) => {
    setDeptIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setError(null);
    if (!displayName.trim()) {
      setError('Укажите имя пользователя');
      return;
    }
    if (mode === 'create' && !/^[a-zA-Z0-9][a-zA-Z0-9._@-]{2,63}$/.test(login.trim())) {
      setError('Логин: 3–64 символа, латиница, цифры, точка, дефис, @ или _');
      return;
    }
    if (mode === 'create' && password.length < 8) {
      setError('Пароль должен быть не короче 8 символов');
      return;
    }
    if (mode === 'edit' && password && password.length < 8) {
      setError('Новый пароль должен быть не короче 8 символов');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'create') {
        await api.createUser({
          login: login.trim(),
          displayName: displayName.trim(),
          password,
          role,
          departmentIds: [...deptIds],
        });
      } else {
        await api.updateUser(target!.id, {
          displayName: displayName.trim(),
          role,
          isActive,
          ...(password ? { password } : {}),
          departmentIds: [...deptIds],
        });
      }
      toast('success', mode === 'create' ? 'Пользователь создан' : 'Пользователь обновлён');
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить пользователя');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={mode === 'create' ? 'Новый пользователь' : 'Пользователь'}
      subtitle={mode === 'edit' ? target?.displayName : 'Локальная учётная запись'}
      onClose={onClose}
      size="md"
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="form-row form-row-2">
          <Field label="Логин" required={mode === 'create'}>
            <input
              className="input"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder="i.ivanov"
              disabled={mode === 'edit'}
            />
          </Field>
          <Field label="Имя и фамилия" required>
            <input
              className="input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Иван Иванов"
              maxLength={120}
            />
          </Field>
        </div>

        <div className="form-row form-row-2">
          <Field label="Роль">
            <select
              className="input"
              value={role}
              onChange={(e) => setRole(e.target.value as 'admin' | 'user')}
            >
              <option value="user">Пользователь</option>
              <option value="admin">Администратор</option>
            </select>
          </Field>
          <Field
            label={mode === 'create' ? 'Пароль' : 'Новый пароль'}
            required={mode === 'create'}
            hint={mode === 'edit' ? 'Оставьте пустым, чтобы не менять' : 'Минимум 8 символов'}
          >
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="••••••••"
            />
          </Field>
        </div>

        {mode === 'edit' && (
          <label className="switch-row">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Учётная запись активна</span>
          </label>
        )}

        <Field label="Департаменты">
          <div className="dept-checks">
            {departments.map((d) => {
              const checked = deptIds.has(d.id);
              return (
                <label key={d.id} className={`dept-check ${checked ? 'is-checked' : ''}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggleDept(d.id)} />
                  <DeptBadge dept={d} size={20} />
                  <span>{d.name}</span>
                </label>
              );
            })}
          </div>
        </Field>

        {error && (
          <div className="form-error" role="alert">
            <Icon name="alert-triangle" size={16} />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */

function HolidaysPanel({
  holidays,
  onChanged,
  onDelete,
  onUnauthorized,
}: {
  holidays: Holiday[];
  onChanged: () => Promise<void>;
  onDelete: (holiday: Holiday) => void;
  onUnauthorized: () => void;
}) {
  const toast = useToast();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(() => currentYear);
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'holiday' | 'workday'>('holiday');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const years = useMemo(() => {
    const set = new Set<number>(holidays.map((h) => yearOf(h.date)));
    for (let y = currentYear - 1; y <= currentYear + 2; y += 1) set.add(y);
    return [...set].sort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holidays]);

  useEffect(() => {
    if (!years.includes(year)) setYear(years[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [years]);

  const rows = holidays
    .filter((h) => yearOf(h.date) === year)
    .sort((a, b) => a.date.localeCompare(b.date));

  const add = async () => {
    setError(null);
    if (!date) {
      setError('Выберите дату');
      return;
    }
    setBusy(true);
    try {
      await api.createHoliday({ date, kind, name: name.trim() });
      toast('success', 'Исключение добавлено');
      setDate('');
      setName('');
      await onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : 'Не удалось добавить исключение');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card panel">
      <div className="panel-head">
        <div>
          <h2>Производственный календарь</h2>
          <p>
            Суббота и воскресенье считаются выходными автоматически. Здесь задаются праздники и
            переносы: нерабочие дни выделяются красным, рабочие субботы — как рабочие.
          </p>
        </div>
        <select className="input input-compact" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y} год
            </option>
          ))}
        </select>
      </div>

      <div className="holiday-add">
        <input
          className="input"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Дата"
        />
        <select
          className="input"
          value={kind}
          onChange={(e) => setKind(e.target.value as 'holiday' | 'workday')}
          aria-label="Тип дня"
        >
          <option value="holiday">Нерабочий праздничный день</option>
          <option value="workday">Рабочий день (перенос)</option>
        </select>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Название (необязательно)"
          maxLength={200}
        />
        <button type="button" className="btn btn-primary" onClick={add} disabled={busy}>
          <Icon name="plus" size={16} />
          {busy ? 'Добавляем…' : 'Добавить'}
        </button>
      </div>
      {error && (
        <div className="form-error" role="alert">
          <Icon name="alert-triangle" size={16} />
          <span>{error}</span>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon="calendar"
          title={`Нет исключений на ${year} год`}
          description="Добавьте праздники и переносы, чтобы календарь отображал нерабочие дни."
        />
      ) : (
        <div className="holiday-list">
          {rows.map((h) => {
            const wd = weekdayIndex(h.date);
            return (
              <div className="holiday-row" key={h.date}>
                <span className={`holiday-date ${wd >= 5 ? 'is-weekend' : ''}`}>
                  <span className="holiday-day">{partitionDay(h.date)}</span>
                  <span className="holiday-month">
                    {monthNom(partsOf(h.date).m)}, {WEEKDAYS_SHORT[wd]}
                  </span>
                </span>
                <span className="holiday-name">{h.name || 'Без названия'}</span>
                <span className={`badge ${h.kind === 'workday' ? 'badge-green' : 'badge-red'}`}>
                  {h.kind === 'workday' ? 'Рабочий' : 'Нерабочий'}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  title="Удалить исключение"
                  onClick={() => onDelete(h)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <p className="panel-note">
        Основание для 2026–2027: постановления Правительства РФ № 1466 от 24.09.2025 и № 1187 от
        17.09.2026. Список можно пополнять при публикации новых переносов.
      </p>
    </section>
  );
}

function partitionDay(date: string): number {
  return Number(date.slice(8, 10));
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/* ------------------------------------------------------------------ */

function SettingsPanel({ settings, user }: { settings: AppSettings; user: User }) {
  return (
    <section className="card panel">
      <div className="panel-head">
        <div>
          <h2>Настройки</h2>
          <p>Параметры системы и точки подключения внешних сервисов.</p>
        </div>
      </div>

      <div className="settings-grid">
        <div className="setting-card">
          <div className="setting-icon">
            <Icon name="clock" size={18} />
          </div>
          <div>
            <h3>Часовой пояс</h3>
            <p>
              {settings.timezone} (UTC+3). Все события хранятся в локальном времени — перевод
              часов не требуется.
            </p>
          </div>
        </div>

        <div className="setting-card">
          <div className="setting-icon">
            <Icon name="bell" size={18} />
          </div>
          <div>
            <h3>
              Уведомления{' '}
              <span className={`badge ${settings.notificationsEnabled ? 'badge-green' : 'badge-neutral'}`}>
                {settings.notificationsEnabled ? 'включены' : 'выключены'}
              </span>
            </h3>
            <p>
              Заготовка: модуль уже получает события «создано / изменено / перенесено / удалено».
              Канал доставки (e-mail, Telegram, вебхук) подключим отдельной задачей.
            </p>
          </div>
        </div>

        <div className="setting-card">
          <div className="setting-icon">
            <Icon name="shield-check" size={18} />
          </div>
          <div>
            <h3>Аутентификация</h3>
            <p>
              Сейчас — локальные учётные записи ({user.authSource === 'local' ? 'local' : user.authSource}).
              В модели пользователя предусмотрены поля auth_source и external_id для будущего
              подключения Active Directory / LDAP через единый вход.
            </p>
          </div>
        </div>

        <div className="setting-card">
          <div className="setting-icon">
            <Icon name="link" size={18} />
          </div>
          <div>
            <h3>Связь с Focalboard</h3>
            <p>
              Событие хранит ссылку на карточку проекта и открывает её в новой вкладке. API-синхронизация
              не используется — календарь остаётся независимым от версии Focalboard.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
