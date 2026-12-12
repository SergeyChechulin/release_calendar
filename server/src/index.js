import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, createDbStore } from './db.js';
import { parseCookies, SESSION_COOKIE, sessionUser } from './auth.js';
import { coreRoutes } from './routes/core.js';
import { eventRoutes } from './routes/events.js';
import { adminRoutes } from './routes/admin.js';
import { HttpError, unauthorized } from './validate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

const store = createDbStore(openDb());

app.use((req, res, next) => {
  req.store = store;
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  req.sessionToken = token;
  req.user = sessionUser(store, token);
  next();
});

app.use('/api', coreRoutes(store));
app.use('/api', (req, res, next) => {
  if (!req.user) return next(unauthorized());
  next();
});
app.use('/api', eventRoutes(store));
app.use('/api', adminRoutes(store));

// SPA: отдаём собранный фронтенд, если он есть (npm run build)
const distDir = path.join(ROOT, 'web', 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir, { index: false }));
  app.get(/^\/(?!api(\/|$)).*/, (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res
      .status(200)
      .type('html')
      .send(
        '<h1>Календарь релизов</h1><p>Фронтенд ещё не собран. Выполните <code>npm run build</code> ' +
          'или запустите <code>npm run dev</code> (Vite на порту 5173).</p>'
      );
  });
}

app.use((req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Не найдено' } });
});

app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'bad_json', message: 'Некорректный JSON в запросе' } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'server_error', message: 'Внутренняя ошибка сервера' } });
});

app.listen(PORT, HOST, () => {
  console.log(`Календарь релизов: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
