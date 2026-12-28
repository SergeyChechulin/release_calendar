import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, withAlpha } from './Icons';
import { DeptBadge, DeptChip, useToast } from './ui';
import { EventModal } from './EventModal';
import { ConflictDialog } from './ConflictDialog';
import { EventSearch } from './EventSearch';
import { api, ApiError } from '../lib/api';
import {
  addDays,
  dayLabel,
  endTime,
  formatDateRange,
  formatWeekRange,
  hhmm,
  isoFrom,
  isWeekend,
  mondayOf,
  parseStart,
  snapMinutes,
  todayLocal,
  weekdayIndex,
  WEEKDAYS_SHORT,
} from '../lib/dates';
import type {
  CalendarMode,
  Department,
  EventItem,
  Holiday,
  User,
} from '../types';

const ROW_H = 36;

interface CalendarProps {
  user: User;
  departments: Department[];
  holidays: Holiday[];
  onUnauthorized: () => void;
}

type ModalState =
  | { type: 'create'; date: string; time: string }
  | { type: 'edit'; event: EventItem };

type DragState = { id: number } | null;
type DropState = { date: string; minutes: number } | null;
type PendingMove = {
  event: EventItem;
  date: string;
  startTime: string;
  conflicts: EventItem[];
};

function nowMinutesMoscow(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Moscow',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

export function CalendarView({ user, departments, holidays, onUnauthorized }: CalendarProps) {
  const toast = useToast();
  const [weekOffset, setWeekOffset] = useState(0);
  const [mode, setMode] = useState<CalendarMode>('all');
  const [selectedDeptIds, setSelectedDeptIds] = useState<number[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [drop, setDrop] = useState<DropState>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [highlightTick, setHighlightTick] = useState(0);
  const scrolledHighlightRef = useRef('');
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const today = todayLocal();
  const baseMonday = mondayOf(today);
  const monday = addDays(baseMonday, weekOffset * 7);
  const weekStarts = useMemo(
    () => [addDays(monday, -7), monday, addDays(monday, 7)],
    [monday]
  );
  const from = weekStarts[0];
  const to = addDays(weekStarts[2], 6);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.events(from, to);
      setEvents(res.events);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      toast('error', err instanceof Error ? err.message : 'Не удалось загрузить события');
    } finally {
      setLoading(false);
    }
  }, [from, to, onUnauthorized, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const holidayByDate = useMemo(() => {
    const map = new Map<string, Holiday>();
    for (const h of holidays) map.set(h.date, h);
    return map;
  }, [holidays]);

  const myDeptIds = useMemo(
    () => new Set(user.departments.map((d) => d.id)),
    [user.departments]
  );

  const filtered = useMemo(() => {
    return events.filter((ev) => {
      if (mode === 'mine' && !myDeptIds.has(ev.department.id)) return false;
      if (mode === 'impact' && !ev.impacts.some((d) => myDeptIds.has(d.id))) return false;
      if (selectedDeptIds.length > 0) {
        const selected = new Set(selectedDeptIds);
        const hit =
          selected.has(ev.department.id) || ev.impacts.some((d) => selected.has(d.id));
        if (!hit) return false;
      }
      return true;
    });
  }, [events, mode, myDeptIds, selectedDeptIds]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventItem[]>();
    for (const ev of filtered) {
      const { date } = parseStart(ev.startAt);
      const list = map.get(date) ?? [];
      list.push(ev);
      map.set(date, list);
    }
    return map;
  }, [filtered]);

  const { startHour, endHour } = useMemo(() => {
    let start = 8;
    let end = 20;
    for (const ev of filtered) {
      const { minutes } = parseStart(ev.startAt);
      const finish = minutes + ev.durationMinutes;
      if (minutes < start * 60) start = Math.max(0, Math.floor(minutes / 60));
      if (finish > end * 60) end = Math.min(24, Math.ceil(finish / 60));
    }
    if (end <= start) end = Math.min(24, start + 2);
    return { startHour: start, endHour: end };
  }, [filtered]);

  const hours = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h <= endHour; h += 1) arr.push(h);
    return arr;
  }, [startHour, endHour]);

  const gridHeight = (endHour - startHour) * ROW_H;
  const nowMinutes = nowMinutesMoscow();

  const canCreate = user.role === 'admin' || user.departments.length > 0;
  const defaultCreateDate = today >= from && today <= to ? today : monday;

  const openCreate = (date: string, minutes: number) => {
    if (!canCreate) {
      toast('info', 'Создавать события могут участники департаментов. Обратитесь к администратору.');
      return;
    }
    setModal({ type: 'create', date, time: hhmm(snapMinutes(minutes)) });
  };

  const handleSaved = (event: EventItem) => {
    setEvents((prev) => {
      const idx = prev.findIndex((e) => e.id === event.id);
      if (idx === -1) return [...prev, event];
      const next = [...prev];
      next[idx] = event;
      return next;
    });
  };

  const handleDeleted = (id: number) => {
    setEvents((prev) => prev.filter((e) => e.id !== id));
  };

  const handleSearchSelect = (event: EventItem) => {
    const { date } = parseStart(event.startAt);
    const targetMonday = mondayOf(date);
    const baseMonday = mondayOf(todayLocal());
    const diffDays = Math.round(
      (Date.parse(`${targetMonday}T00:00:00Z`) - Date.parse(`${baseMonday}T00:00:00Z`)) /
        86_400_000
    );
    setWeekOffset(Math.round(diffDays / 7));
    setMode('all');
    setSelectedDeptIds([]);
    setHighlightId(event.id);
    setHighlightTick((t) => t + 1);
  };

  // Прокручиваем к выбранному из поиска событию, когда оно появилось в календаре.
  useEffect(() => {
    if (highlightId === null) return;
    const key = `${highlightId}:${highlightTick}`;
    if (scrolledHighlightRef.current === key) return;
    const el = document.querySelector(`.event[data-event-id="${highlightId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      scrolledHighlightRef.current = key;
    }
  }, [highlightId, highlightTick, events, loading]);

  const performMove = async (ev: EventItem, date: string, time: string) => {
    const snapshot = events;
    setEvents((prev) =>
      prev.map((e) => (e.id === ev.id ? { ...e, startAt: isoFrom(date, time) } : e))
    );
    try {
      const res = await api.moveEvent(ev.id, date, time);
      setEvents((prev) => prev.map((e) => (e.id === ev.id ? res.event : e)));
      toast('success', `«${ev.title}» перенесено на ${dayLabel(date)}`);
    } catch (err) {
      setEvents(snapshot);
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      toast('error', err instanceof Error ? err.message : 'Не удалось перенести событие');
    }
  };

  const requestMove = async (ev: EventItem, date: string, minutes: number) => {
    if (!ev.canEdit) return;
    const time = hhmm(snapMinutes(minutes));
    const current = parseStart(ev.startAt);
    if (current.date === date && current.time === time) return;
    try {
      // Проверяем, не пересекается ли перенос с событиями, которые могут
      // повлиять на департамент-владельца (само событие исключаем).
      const { conflicts } = await api.eventConflicts({
        departmentId: ev.department.id,
        startDate: date,
        startTime: time,
        durationMinutes: ev.durationMinutes,
        excludeEventId: ev.id,
      });
      if (conflicts.length > 0) {
        setPendingMove({ event: ev, date, startTime: time, conflicts });
        return;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized();
        return;
      }
      toast('error', err instanceof Error ? err.message : 'Не удалось проверить пересечения');
      return;
    }
    await performMove(ev, date, time);
  };

  const confirmMove = () => {
    if (!pendingMove) return;
    const { event, date, startTime } = pendingMove;
    setPendingMove(null);
    void performMove(event, date, startTime);
  };

  const toggleDeptFilter = (id: number) => {
    setSelectedDeptIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const totalWeekEvents = (weekStart: string) => {
    let count = 0;
    for (let i = 0; i < 7; i += 1) {
      count += eventsByDate.get(addDays(weekStart, i))?.length ?? 0;
    }
    return count;
  };

  return (
    <div className="calendar-page">
      <section className="card toolbar">
        <div className="toolbar-main">
          <div className="week-switcher" role="group" aria-label="Навигация по неделям">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setWeekOffset((w) => w - 3)}
              title="На 3 недели назад"
              aria-label="На 3 недели назад"
            >
              <Icon name="chevrons-left" size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setWeekOffset((w) => w - 1)}
              title="Предыдущая неделя"
              aria-label="Предыдущая неделя"
            >
              <Icon name="chevron-left" size={18} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setWeekOffset(0)}
            >
              Сегодня
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setWeekOffset((w) => w + 1)}
              title="Следующая неделя"
              aria-label="Следующая неделя"
            >
              <Icon name="chevron-right" size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setWeekOffset((w) => w + 3)}
              title="На 3 недели вперёд"
              aria-label="На 3 недели вперёд"
            >
              <Icon name="chevrons-right" size={18} />
            </button>
          </div>

          <div className="range-block">
            <div className="range-title">
              <span className="range-wide">{formatDateRange(from, to)}</span>
              <span className="range-narrow">{formatWeekRange(weekStarts[1])}</span>
              {weekOffset === 0 && <span className="badge badge-accent">текущая</span>}
            </div>
            <div className="range-sub">
              {selectedDeptIds.length === 0 && mode === 'all'
                ? 'Все департаменты'
                : `${filtered.length} из ${events.length} событий по фильтру`}
            </div>
          </div>
        </div>

        <div className="toolbar-actions">
          <div className="segmented" role="group" aria-label="Фильтр событий">
            <button
              type="button"
              className={mode === 'all' ? 'is-active' : ''}
              onClick={() => setMode('all')}
            >
              Все
            </button>
            <button
              type="button"
              className={mode === 'mine' ? 'is-active' : ''}
              onClick={() => setMode('mine')}
            >
              Мой департамент
            </button>
            <button
              type="button"
              className={mode === 'impact' ? 'is-active' : ''}
              onClick={() => setMode('impact')}
            >
              Влияет на меня
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => openCreate(defaultCreateDate, 10 * 60)}
            disabled={!canCreate}
            title={canCreate ? undefined : 'Нужно состоять в департаменте'}
          >
            <Icon name="plus" size={16} />
            Новое событие
          </button>
        </div>
      </section>

      <section className="card search-card">
        <EventSearch onSelect={handleSearchSelect} />
      </section>

      <section className="card filters">
        <span className="filters-label">Департаменты</span>
        <div className="chips">
          {departments.map((d) => (
            <DeptChip
              key={d.id}
              dept={d}
              size="sm"
              active={selectedDeptIds.includes(d.id)}
              onClick={() => toggleDeptFilter(d.id)}
            />
          ))}
        </div>
        {selectedDeptIds.length > 0 && (
          <button
            type="button"
            className="link-btn"
            onClick={() => setSelectedDeptIds([])}
          >
            Сбросить
          </button>
        )}
      </section>

      {!canCreate && (
        <div className="notice notice-info">
          <Icon name="info" size={16} />
          <span>
            Вы пока не добавлены ни в один департамент: календарь доступен для просмотра,
            создание событий — после добавления администратором.
          </span>
        </div>
      )}

      {loading && (
        <div className="loading-strip">
          <span className="spinner" />
          Загружаем события…
        </div>
      )}

      <div className="weeks">
        {weekStarts.map((weekStart, idx) => (
          <WeekSection
            key={weekStart}
            weekStart={weekStart}
            isCurrent={weekStart === baseMonday}
            isAnchor={idx === 1}
            isSide={idx !== 1}
            today={today}
            nowMinutes={nowMinutes}
            startHour={startHour}
            endHour={endHour}
            hours={hours}
            gridHeight={gridHeight}
            eventsByDate={eventsByDate}
            holidayByDate={holidayByDate}
            totalEvents={totalWeekEvents(weekStart)}
            dragId={dragId}
            highlightId={highlightId}
            drop={drop}
            onDragStart={(ev, e) => {
              if (!ev.canEdit) return;
              e.dataTransfer.setData('text/plain', String(ev.id));
              e.dataTransfer.effectAllowed = 'move';
              setDragId(ev.id);
              setDrop(null);
            }}
            onDragEnd={() => {
              setDragId(null);
              setDrop(null);
            }}
            onDragOver={(date, minutes) => {
              setDrop({ date, minutes });
            }}
            onDropEvent={(id, date, minutes) => {
              setDragId(null);
              setDrop(null);
              const ev = events.find((e) => e.id === id);
              if (ev) void requestMove(ev, date, minutes);
            }}
            onDropCancel={() => setDrop(null)}
            onOpenCreate={openCreate}
            onOpenEdit={(event) => setModal({ type: 'edit', event })}
          />
        ))}
      </div>

      {modal?.type === 'create' && (
        <EventModal
          mode="create"
          initial={{ date: modal.date, time: modal.time }}
          user={user}
          departments={departments}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}
      {modal?.type === 'edit' && (
        <EventModal
          mode="edit"
          event={modal.event}
          user={user}
          departments={departments}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      )}
      {pendingMove && (
        <ConflictDialog
          conflicts={pendingMove.conflicts}
          department={pendingMove.event.department}
          date={pendingMove.date}
          startTime={pendingMove.startTime}
          durationMinutes={pendingMove.event.durationMinutes}
          cancelLabel="Отменить перенос"
          confirmLabel={user.role === 'admin' ? 'Перенести всё равно' : undefined}
          restrictionNote={
            user.role === 'admin'
              ? undefined
              : 'Перенести событие на это время, несмотря на пересечение, может только администратор.'
          }
          busyLabel="Переносим…"
          onCancel={() => setPendingMove(null)}
          onConfirm={confirmMove}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

interface WeekProps {
  weekStart: string;
  isCurrent: boolean;
  isAnchor: boolean;
  isSide: boolean;
  today: string;
  nowMinutes: number;
  startHour: number;
  endHour: number;
  hours: number[];
  gridHeight: number;
  eventsByDate: Map<string, EventItem[]>;
  holidayByDate: Map<string, Holiday>;
  totalEvents: number;
  dragId: number | null;
  highlightId: number | null;
  drop: DropState;
  onDragStart: (ev: EventItem, e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (date: string, minutes: number) => void;
  onDropEvent: (id: number, date: string, minutes: number) => void;
  onDropCancel: () => void;
  onOpenCreate: (date: string, minutes: number) => void;
  onOpenEdit: (event: EventItem) => void;
}

function WeekSection({
  weekStart,
  isCurrent,
  isAnchor,
  isSide,
  today,
  nowMinutes,
  startHour,
  endHour,
  hours,
  gridHeight,
  eventsByDate,
  holidayByDate,
  totalEvents,
  dragId,
  highlightId,
  drop,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDropEvent,
  onDropCancel,
  onOpenCreate,
  onOpenEdit,
}: WeekProps) {
  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  return (
    <section
      className={`card week ${isAnchor ? 'week-current' : ''} ${isSide ? 'week-side' : ''}`}
      data-week={weekStart}
    >
      <div className="week-head">
        <div className="week-head-left">
          <span className="week-title">{formatWeekRange(weekStart)}</span>
          {isCurrent && <span className="week-badge">текущая неделя</span>}
        </div>
        <span className="week-count">
          <Icon name="calendar" size={14} />
          {totalEvents > 0 ? `${totalEvents} событий` : 'нет событий'}
        </span>
      </div>

      <div className="week-scroll">
        <div className="week-grid" style={{ minWidth: 780 }}>
          <div className="grid-head">
            <div className="grid-gutter-head" />
            {days.map((date) => {
              const weekend = isWeekend(date);
              const holiday = holidayByDate.get(date);
              const isToday = date === today;
              return (
                <div
                  key={date}
                  className={`day-head ${weekend ? 'is-weekend' : ''} ${
                    holiday ? 'is-holiday' : ''
                  } ${isToday ? 'is-today' : ''}`}
                  title={holiday ? holiday.name : undefined}
                >
                  <span className="day-dow">{WEEKDAYS_SHORT[weekdayIndex(date)]}</span>
                  <span className="day-num">{Number(date.slice(8, 10))}</span>
                  {holiday ? (
                    <span className="day-note day-note-holiday" title={holiday.name}>
                      {holiday.name}
                    </span>
                  ) : weekend ? (
                    <span className="day-note day-note-weekend">выходной</span>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="grid-body" style={{ height: gridHeight }}>
            <div className="hour-gutter">
              {hours.map((h) => (
                <span
                  key={h}
                  className="hour-label"
                  style={{ top: (h - startHour) * ROW_H }}
                >
                  {hhmm(h * 60)}
                </span>
              ))}
            </div>

            <div className="day-cols">
              {days.map((date) => {
                const weekend = isWeekend(date);
                const holiday = holidayByDate.get(date);
                const isToday = date === today;
                const dayEvents = eventsByDate.get(date) ?? [];
                return (
                  <DayColumn
                    key={date}
                    date={date}
                    weekend={weekend}
                    holiday={holiday}
                    isToday={isToday}
                    nowMinutes={nowMinutes}
                    startHour={startHour}
                    endHour={endHour}
                    dayEvents={dayEvents}
                    dropMinutes={drop?.date === date ? drop.minutes : null}
                    dragId={dragId}
                    highlightId={highlightId}
                    onDragStart={onDragStart}
                    onDragEnd={onDragEnd}
                    onDragOver={onDragOver}
                    onDropEvent={onDropEvent}
                    onDropCancel={onDropCancel}
                    onOpenCreate={onOpenCreate}
                    onOpenEdit={onOpenEdit}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

interface DayProps {
  date: string;
  weekend: boolean;
  holiday?: Holiday;
  isToday: boolean;
  nowMinutes: number;
  startHour: number;
  endHour: number;
  dayEvents: EventItem[];
  dropMinutes: number | null;
  dragId: number | null;
  highlightId: number | null;
  onDragStart: (ev: EventItem, e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragOver: (date: string, minutes: number) => void;
  onDropEvent: (id: number, date: string, minutes: number) => void;
  onDropCancel: () => void;
  onOpenCreate: (date: string, minutes: number) => void;
  onOpenEdit: (event: EventItem) => void;
}

function DayColumn({
  date,
  weekend,
  holiday,
  isToday,
  nowMinutes,
  startHour,
  endHour,
  dayEvents,
  dropMinutes,
  dragId,
  highlightId,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDropEvent,
  onDropCancel,
  onOpenCreate,
  onOpenEdit,
}: DayProps) {
  const ref = useRef<HTMLDivElement>(null);

  const minutesFromEventY = (clientY: number): number => {
    const el = ref.current;
    if (!el) return startHour * 60;
    const rect = el.getBoundingClientRect();
    const y = clientY - rect.top;
    return startHour * 60 + (y / ROW_H) * 60;
  };

  const layout = useMemo(() => layoutDay(dayEvents, startHour, endHour), [dayEvents, startHour, endHour]);

  const showNow = isToday && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;

  return (
    <div
      ref={ref}
      className={`day-col ${weekend ? 'is-weekend' : ''} ${holiday ? 'is-holiday' : ''} ${
        isToday ? 'is-today' : ''
      } ${dropMinutes !== null ? 'is-drop-target' : ''}`}
      data-date={date}
      onClick={(e) => {
        const minutes = minutesFromEventY(e.clientY);
        onOpenCreate(date, snapMinutes(minutes));
      }}
      onDragOver={(e) => {
        if (dragId === null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        onDragOver(date, snapMinutes(minutesFromEventY(e.clientY)));
      }}
      onDrop={(e) => {
        e.preventDefault();
        const id = Number(e.dataTransfer.getData('text/plain'));
        if (!Number.isInteger(id) || id < 1) {
          onDropCancel();
          return;
        }
        onDropEvent(id, date, snapMinutes(minutesFromEventY(e.clientY)));
      }}
    >
      {showNow && (
        <div className="now-line" style={{ top: ((nowMinutes - startHour * 60) / 60) * ROW_H }}>
          <span className="now-dot" />
        </div>
      )}

      {layout.map(({ ev, col, total }) => {
        const { minutes } = parseStart(ev.startAt);
        const visibleStart = Math.max(minutes, startHour * 60);
        const visibleEnd = Math.min(minutes + ev.durationMinutes, endHour * 60);
        const top = ((visibleStart - startHour * 60) / 60) * ROW_H;
        const rawHeight = ((visibleEnd - visibleStart) / 60) * ROW_H;
        const height = Math.max(rawHeight, 22);
        const compact = height < 46;
        const actionsVisible = height >= 62;
        const width = `calc(${100 / total}% - 4px)`;
        const left = `calc(${(100 / total) * col}% + 2px)`;
        return (
          <div
            key={ev.id}
            className={`event ${compact ? 'event-compact' : ''} ${
              dragId === ev.id ? 'is-dragging' : ''
            } ${ev.canEdit ? 'is-editable' : 'is-readonly'} ${
              highlightId === ev.id ? 'is-highlighted' : ''
            }`}
            style={{
              top,
              height,
              left,
              width,
              background: withAlpha(ev.department.color, 0.1),
              borderLeftColor: ev.department.color,
            }}
            draggable={ev.canEdit}
            data-event-id={ev.id}
            onDragStart={(e) => onDragStart(ev, e)}
            onDragEnd={onDragEnd}
            onClick={(e) => {
              e.stopPropagation();
              onOpenEdit(ev);
            }}
            title={`${ev.title} · ${hhmm(minutes)}–${endTime(minutes, ev.durationMinutes)} · ${
              ev.department.name
            }`}
          >
            <div className="event-title-row">
              <DeptBadge dept={ev.department} size={15} className="event-dept-badge" />
              <span className="event-title">{ev.title}</span>
            </div>
            {!compact && (
              <div className="event-time">
                {hhmm(minutes)}–{endTime(minutes, ev.durationMinutes)}
                <span className="event-dept">{ev.department.name}</span>
              </div>
            )}
            {actionsVisible && ev.impacts.length > 0 && (
              <div className="event-impacts">
                <Icon name="arrow-right" size={12} />
                {ev.impacts.slice(0, 4).map((d) => (
                  <DeptBadge key={d.id} dept={d} size={14} />
                ))}
                {ev.impacts.length > 4 && (
                  <span className="event-more">+{ev.impacts.length - 4}</span>
                )}
              </div>
            )}
            {ev.projectUrl && !compact && <span className="event-link-dot" title="Есть ссылка" />}
          </div>
        );
      })}

      {dropMinutes !== null && (
        <div
          className="drop-line"
          style={{ top: ((dropMinutes - startHour * 60) / 60) * ROW_H }}
        >
          <span className="drop-label">{hhmm(dropMinutes)}</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function layoutDay(dayEvents: EventItem[], startHour: number, endHour: number) {
  const items = dayEvents
    .map((ev) => {
      const { minutes } = parseStart(ev.startAt);
      return {
        ev,
        start: minutes,
        end: Math.min(minutes + ev.durationMinutes, endHour * 60),
      };
    })
    .filter((x) => x.end > startHour * 60 && x.start < endHour * 60)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const groups: { items: typeof items; end: number }[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (!last || item.start >= last.end) {
      groups.push({ items: [item], end: item.end });
    } else {
      last.items.push(item);
      last.end = Math.max(last.end, item.end);
    }
  }

  const result: { ev: EventItem; col: number; total: number }[] = [];
  for (const group of groups) {
    const columns: number[] = [];
    const placed: { ev: EventItem; col: number }[] = [];
    for (const item of group.items) {
      let col = columns.findIndex((end) => end <= item.start);
      if (col === -1) {
        col = columns.length;
        columns.push(item.end);
      } else {
        columns[col] = item.end;
      }
      placed.push({ ev: item.ev, col });
    }
    const total = Math.max(columns.length, 1);
    for (const p of placed) result.push({ ...p, total });
  }
  return result;
}
