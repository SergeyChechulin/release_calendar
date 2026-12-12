import { Icon } from './Icons';
import { Avatar } from './ui';
import type { User } from '../types';

export function TopBar({
  user,
  page,
  onNavigate,
  onLogout,
}: {
  user: User;
  page: 'calendar' | 'admin';
  onNavigate: (page: 'calendar' | 'admin') => void;
  onLogout: () => void;
}) {
  const isAdmin = user.role === 'admin';
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="calendar" size={19} />
          </span>
          <div className="brand-text">
            <span className="brand-title">Календарь релизов</span>
            <span className="brand-sub">Планирование обновлений по департаментам</span>
          </div>
        </div>

        <nav className="topnav" aria-label="Разделы">
          <button
            type="button"
            className={`topnav-link ${page === 'calendar' ? 'is-active' : ''}`}
            onClick={() => onNavigate('calendar')}
          >
            <Icon name="calendar" size={16} />
            <span>Календарь</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`topnav-link ${page === 'admin' ? 'is-active' : ''}`}
              onClick={() => onNavigate('admin')}
            >
              <Icon name="sliders" size={16} />
              <span>Администрирование</span>
            </button>
          )}
        </nav>

        <div className="userbox">
          <Avatar name={user.displayName} size={32} tone="#4f46e5" />
          <div className="user-meta">
            <span className="user-name">{user.displayName}</span>
            <span className="user-role">
              {isAdmin ? 'Администратор' : user.departments.map((d) => d.name).join(', ') || 'Без департамента'}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onLogout} title="Выйти" aria-label="Выйти">
            <Icon name="log-out" size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
