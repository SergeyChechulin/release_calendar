import { isValidDateStr, isValidTimeStr } from './time.js';

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export const badRequest = (msg, code = 'bad_request') => new HttpError(400, msg, code);
export const unauthorized = (msg = 'Требуется вход в систему') => new HttpError(401, msg, 'unauthorized');
export const forbidden = (msg = 'Недостаточно прав') => new HttpError(403, msg, 'forbidden');
export const notFound = (msg = 'Не найдено') => new HttpError(404, msg, 'not_found');
export const conflict = (msg, code = 'conflict') => new HttpError(409, msg, code);

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function requireInt(value, name, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw badRequest(`Некорректное значение «${name}»`);
  }
  return n;
}

export function requireString(value, name, { min = 1, max = 200 } = {}) {
  if (typeof value !== 'string') throw badRequest(`Не указано поле «${name}»`);
  const trimmed = value.trim();
  if (trimmed.length < min) throw badRequest(`Поле «${name}» не может быть пустым`);
  if (trimmed.length > max) throw badRequest(`Поле «${name}» длиннее ${max} символов`);
  return trimmed;
}

export function optionalString(value, name, { max = 2000 } = {}) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw badRequest(`Некорректное поле «${name}»`);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) throw badRequest(`Поле «${name}» длиннее ${max} символов`);
  return trimmed;
}

export function requireDate(value, name = 'дата') {
  if (!isValidDateStr(value)) throw badRequest(`Некорректная ${name}`);
  return value;
}

export function requireTime(value, name = 'время') {
  if (!isValidTimeStr(value)) throw badRequest(`Некорректное ${name}`);
  return value;
}

export function requireUrl(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw badRequest('Ссылка должна быть строкой');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) throw badRequest('Ссылка длиннее 500 символов');
  let url;
  try {
    url = new URL(trimmed);
  } catch {
    throw badRequest('Ссылка должна начинаться с http:// или https://');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw badRequest('Ссылка должна начинаться с http:// или https://');
  }
  return trimmed;
}

export function requireLogin(value) {
  if (typeof value !== 'string') throw badRequest('Укажите логин');
  const login = value.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._@-]{2,63}$/.test(login)) {
    throw badRequest('Логин: 3–64 символа, латиница, цифры, точка, дефис, @ или _');
  }
  return login;
}

export function requirePassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw badRequest('Пароль должен быть не короче 8 символов');
  }
  if (value.length > 200) throw badRequest('Пароль слишком длинный');
  return value;
}

export function requireRole(value) {
  if (value !== 'admin' && value !== 'user') throw badRequest('Некорректная роль');
  return value;
}

export function requireIdList(value, name) {
  if (!Array.isArray(value)) throw badRequest(`Поле «${name}» должно быть списком`);
  const ids = [...new Set(value.map((v) => Number(v)))];
  if (ids.some((id) => !Number.isInteger(id) || id < 1)) {
    throw badRequest(`Некорректный список «${name}»`);
  }
  return ids;
}

export function requireIcon(value) {
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,40}$/.test(value)) {
    throw badRequest('Некорректный значок департамента');
  }
  return value;
}

export function requireColor(value) {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) {
    throw badRequest('Цвет должен быть в формате #RRGGBB');
  }
  return value.toLowerCase();
}
