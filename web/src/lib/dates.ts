const MONTHS_GEN = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MONTHS_NOM = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const WEEKDAYS_FULL = [
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
  'воскресенье',
];

const pad = (n: number) => String(n).padStart(2, '0');

export function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function dateFromParts(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d));
}

export function partsOf(dateStr: string): { y: number; m: number; d: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y, m, d };
}

export function addDays(dateStr: string, days: number): string {
  const { y, m, d } = partsOf(dateStr);
  return dateFromParts(y, m, d + days).toISOString().slice(0, 10);
}

export function weekdayIndex(dateStr: string): number {
  const { y, m, d } = partsOf(dateStr);
  return (dateFromParts(y, m, d).getUTCDay() + 6) % 7;
}

export function isWeekend(dateStr: string): boolean {
  return weekdayIndex(dateStr) >= 5;
}

export function mondayOf(dateStr: string): string {
  const idx = weekdayIndex(dateStr);
  return addDays(dateStr, -idx);
}

export function monthGen(m: number): string {
  return MONTHS_GEN[m - 1] ?? '';
}

export function monthNom(m: number): string {
  return MONTHS_NOM[m - 1] ?? '';
}

export function dayLabel(dateStr: string): string {
  const { m, d } = partsOf(dateStr);
  return `${d} ${monthGen(m)}`;
}

export function yearOf(dateStr: string): number {
  return partsOf(dateStr).y;
}

export function formatWeekRange(monday: string): string {
  const sunday = addDays(monday, 6);
  const a = partsOf(monday);
  const b = partsOf(sunday);
  if (a.y === b.y && a.m === b.m) {
    return `${a.d}–${b.d} ${monthGen(b.m)} ${b.y}`;
  }
  if (a.y === b.y) {
    return `${a.d} ${monthGen(a.m)} – ${b.d} ${monthGen(b.m)} ${b.y}`;
  }
  return `${a.d} ${monthGen(a.m)} ${a.y} – ${b.d} ${monthGen(b.m)} ${b.y}`;
}

export function formatDateRange(from: string, to: string): string {
  const a = partsOf(from);
  const b = partsOf(to);
  if (a.y === b.y && a.m === b.m) {
    return `${a.d}–${b.d} ${monthGen(b.m)} ${b.y}`;
  }
  return `${a.d} ${monthGen(a.m)} – ${b.d} ${monthGen(b.m)} ${b.y}`;
}

export function parseStart(iso: string): { date: string; minutes: number; time: string } {
  const date = iso.slice(0, 10);
  const time = iso.slice(11, 16);
  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return { date, minutes, time };
}

export function hhmm(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function endTime(startMinutes: number, duration: number): string {
  return hhmm(startMinutes + duration);
}

export function isoFrom(date: string, time: string): string {
  return `${date}T${time.length === 5 ? `${time}:00` : time}+03:00`;
}

export function snapMinutes(minutes: number, step = 15): number {
  return Math.max(0, Math.min(1439, Math.round(minutes / step) * step));
}

export function addMinutesToDate(date: string, startTime: string, minutes: number): string {
  const base = startTime.slice(0, 5);
  const total = Number(base.slice(0, 2)) * 60 + Number(base.slice(3, 5)) + minutes;
  const dayOffset = Math.floor(total / 1440);
  return `${addDays(date, dayOffset)}T${hhmm(total)}:00+03:00`;
}

export function humanDate(dateStr: string): string {
  const { m, d } = partsOf(dateStr);
  return `${d} ${monthGen(m)} ${partsOf(dateStr).y}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
