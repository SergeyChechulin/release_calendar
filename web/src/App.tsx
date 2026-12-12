import { useCallback, useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { LoginScreen } from './components/LoginScreen';
import { CalendarView } from './components/CalendarView';
import { AdminPage } from './components/AdminPage';
import { ToastHost } from './components/ui';
import { api, ApiError } from './lib/api';
import type { BootstrapData } from './types';

export default function App() {
  const [session, setSession] = useState<BootstrapData | null>(null);
  const [booted, setBooted] = useState(false);
  const [page, setPage] = useState<'calendar' | 'admin'>('calendar');

  const bootstrap = useCallback(async () => {
    try {
      const data = await api.bootstrap();
      setSession(data);
      return data;
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) {
        console.error(err);
      }
      setSession(null);
      return null;
    }
  }, []);

  useEffect(() => {
    bootstrap().finally(() => setBooted(true));
  }, [bootstrap]);

  const login = async (loginValue: string, password: string) => {
    await api.login(loginValue, password);
    await bootstrap();
    setPage('calendar');
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      /* сессия могла истечь */
    }
    setSession(null);
    setPage('calendar');
  };

  const refresh = async () => {
    const data = await bootstrap();
    if (!data) setPage('calendar');
  };

  if (!booted) {
    return (
      <div className="app-loading">
        <span className="spinner spinner-lg" />
        <span>Загружаем календарь…</span>
      </div>
    );
  }

  if (!session) {
    return (
      <ToastHost>
        <LoginScreen onLogin={login} />
      </ToastHost>
    );
  }

  const isAdmin = session.user.role === 'admin';
  const effectivePage = page === 'admin' && !isAdmin ? 'calendar' : page;

  return (
    <ToastHost>
      <TopBar
        user={session.user}
        page={effectivePage}
        onNavigate={(next) => setPage(next)}
        onLogout={logout}
      />
      <main className="container">
        {effectivePage === 'calendar' ? (
          <CalendarView
            user={session.user}
            departments={session.departments}
            holidays={session.holidays}
            onUnauthorized={() => setSession(null)}
          />
        ) : (
          <AdminPage
            user={session.user}
            departments={session.departments}
            settings={session.settings}
            onRefresh={refresh}
            onUnauthorized={() => setSession(null)}
          />
        )}
      </main>
      <footer className="app-footer">
        Календарь релизов · внутренняя система · {session.settings.timezone}
      </footer>
    </ToastHost>
  );
}
