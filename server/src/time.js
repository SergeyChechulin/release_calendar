// Работа со временем. Система рассчитана на один корпоративный часовой пояс
// (Europe/Moscow, UTC+3, без перехода на летнее время).
export const TIMEZONE = 'Europe/Moscow';
export const OFFSET_MINUTES = 180;

const pad2 = (n) => String(n).padStart(2, '0');

/** Локальное время в формате 2026-12-14T10:30:00+03:00 */
export function formatLocal(date) {
  const shifted = new Date(date.getTime() + OFFSET_MINUTES * 60_000);
  return `${shifted.toISOString().slice(0, 19)}+03:00`;
}

export function nowIso() {
  return formatLocal(new Date());
}

/** Собирает Date из локальных даты и времени (Москва). */
export function parseLocalDateTime(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - OFFSET_MINUTES * 60_000);
}

export function isValidDateStr(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidTimeStr(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isValidIsoLocal(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+03:00$/.test(value);
}

/** YYYY-MM-DD из локальной ISO-строки */
export function dateOf(iso) {
  return iso.slice(0, 10);
}

/** Минуты от начала суток из локальной ISO-строки */
export function minutesOf(iso) {
  return Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
}

export function timeOf(iso) {
  return iso.slice(11, 16);
}

/** Прибавить дни к строке YYYY-MM-DD */
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Понедельник недели, содержащей dateStr */
export function mondayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = (dt.getUTCDay() + 6) % 7; // 0 = понедельник
  return addDays(dateStr, -dow);
}

/** Сегодняшняя дата по Москве */
export function todayLocal() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date());
}

/** 0 = понедельник ... 6 = воскресенье */
export function weekdayOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
