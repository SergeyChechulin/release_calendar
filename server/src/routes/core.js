import express from 'express';
import {
  verifyPassword,
  createSession,
  destroySession,
  parseCookies,
  SESSION_COOKIE,
  cookieHeader,
  clearCookieHeader,
  tooManyAttempts,
  registerFailedAttempt,
  clearAttempts,
} from '../auth.js';
import { userDto, listDepartments, settingsDto, listHolidays } from '../dto.js';
import { asyncHandler, badRequest, unauthorized, HttpError } from '../validate.js';

export function coreRoutes(store) {
  const router = express.Router();

  router.get('/health', (req, res) => {
    res.json({ ok: true });
  });

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      const login = String(req.body?.login || '').trim();
      const password = String(req.body?.password || '');
      if (!login || !password) throw badRequest('Введите логин и пароль');
      if (tooManyAttempts(login)) {
        throw new HttpError(429, 'Слишком много попыток входа. Попробуйте через 10 минут.', 'rate_limited');
      }
      const user = store.get('SELECT * FROM users WHERE login = ?', login);
      if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
        registerFailedAttempt(login);
        throw unauthorized('Неверный логин или пароль');
      }
      clearAttempts(login);
      const { token, maxAge } = createSession(store, user.id);
      res.setHeader('Set-Cookie', cookieHeader(token, maxAge));
      res.json({ user: userDto(store, user) });
    })
  );

  router.post('/auth/logout', (req, res) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    destroySession(store, token);
    res.setHeader('Set-Cookie', clearCookieHeader());
    res.json({ ok: true });
  });

  router.get(
    '/bootstrap',
    asyncHandler(async (req, res) => {
      if (!req.user) throw unauthorized();
      res.json({
        user: userDto(store, req.user),
        departments: listDepartments(store, { includeMembers: true }),
        settings: settingsDto(store),
        holidays: listHolidays(store),
      });
    })
  );

  router.get(
    '/me',
    asyncHandler(async (req, res) => {
      if (!req.user) throw unauthorized();
      res.json({ user: userDto(store, req.user) });
    })
  );

  return router;
}
