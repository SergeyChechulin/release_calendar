import { useState } from 'react';
import { Icon } from './Icons';

export function LoginScreen({
  onLogin,
  initialError,
}: {
  onLogin: (login: string, password: string) => Promise<void>;
  initialError?: string | null;
}) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!login.trim() || !password) {
      setError('Введите логин и пароль');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onLogin(login.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-glow" aria-hidden="true" />
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark brand-mark-lg">
            <Icon name="calendar" size={26} />
          </span>
          <div>
            <h1>Календарь релизов</h1>
            <p>Релизы и обновления по департаментам</p>
          </div>
        </div>

        <form onSubmit={submit} className="login-form" noValidate>
          <label className="field">
            <span className="field-label">Логин</span>
            <input
              className="input"
              autoComplete="username"
              autoFocus
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              placeholder="ivanov"
              disabled={busy}
            />
          </label>
          <label className="field">
            <span className="field-label">Пароль</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              disabled={busy}
            />
          </label>

          {error && (
            <div className="form-error" role="alert">
              <Icon name="alert-triangle" size={16} />
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Входим…' : 'Войти'}
          </button>
        </form>

        <p className="login-note">
          Учётную запись выдаёт администратор. Подключение Active Directory — в следующей версии.
        </p>
      </div>
      <p className="login-footer">Внутренняя система планирования релизов</p>
    </div>
  );
}
