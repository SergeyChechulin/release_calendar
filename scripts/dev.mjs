// Режим разработки: API на :4000 (с авто-перезапуском) + Vite на :5173.
import { spawn } from 'node:child_process';

const env = { ...process.env, PORT: process.env.PORT || '4000' };

const server = spawn(process.execPath, ['--watch', 'server/src/index.js'], {
  stdio: 'inherit',
  env,
});

const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], {
  stdio: 'inherit',
  cwd: 'web',
  env,
});

let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  server.kill(signal);
  vite.kill(signal);
  setTimeout(() => process.exit(0), 200);
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
server.on('exit', (code) => {
  if (!stopping) {
    console.error(`API-сервер завершился (${code})`);
    stop('SIGTERM');
  }
});
vite.on('exit', (code) => {
  if (!stopping) {
    console.error(`Vite завершился (${code})`);
    stop('SIGTERM');
  }
});
