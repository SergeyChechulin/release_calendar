import { useMemo, useState } from 'react';
import { Icon, withAlpha } from './Icons';
import { DeptBadge, Field, Modal, useToast } from './ui';
import { ConflictDialog } from './ConflictDialog';
import { api } from '../lib/api';
import {
  dayLabel,
  endTime,
  hhmm,
  parseStart,
  weekdayIndex,
  WEEKDAYS_FULL,
} from '../lib/dates';
import type { Department, EventInput, EventItem, User } from '../types';

interface Props {
  mode: 'create' | 'edit';
  event?: EventItem;
  initial?: { date: string; time: string };
  user: User;
  departments: Department[];
  onClose: () => void;
  onSaved: (event: EventItem) => void;
  onDeleted: (id: number) => void;
}

const DURATION_PRESETS = [30, 60, 90, 120, 180, 240];
const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

export function EventModal({
  mode,
  event,
  initial,
  user,
  departments,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const toast = useToast();
  const readOnly = mode === 'edit' && !event?.canEdit;
  const allowedDepartments = useMemo(() => {
    if (user.role === 'admin' || readOnly) return departments;
    const myIds = new Set(user.departments.map((d) => d.id));
    return departments.filter((d) => myIds.has(d.id));
  }, [departments, user, readOnly]);

  const start = event ? parseStart(event.startAt) : null;
  const [title, setTitle] = useState(event?.title ?? '');
  const [departmentId, setDepartmentId] = useState<number>(
    event?.department.id ?? allowedDepartments[0]?.id ?? departments[0]?.id ?? 0
  );
  const [date, setDate] = useState(start?.date ?? initial?.date ?? '');
  const [time, setTime] = useState(start?.time ?? initial?.time ?? '10:00');
  const [duration, setDuration] = useState(event?.durationMinutes ?? 60);
  const [projectUrl, setProjectUrl] = useState(event?.projectUrl ?? '');
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [impacts, setImpacts] = useState<Set<number>>(
    () => new Set((event?.impacts ?? []).map((d) => d.id))
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [conflicts, setConflicts] = useState<EventItem[] | null>(null);
  const [pendingPayload, setPendingPayload] = useState<EventInput | null>(null);

  const selectedDept = departments.find((d) => d.id === departmentId) ?? null;

  const toggleImpact = (id: number) => {
    if (id === departmentId) return;
    setImpacts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startMinutes = (() => {
    const [h, m] = time.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  })();
  const finishesNextDay =
    startMinutes !== null && startMinutes + duration >= 24 * 60;
  const endLabel =
    startMinutes !== null ? endTime(startMinutes, duration) : '—';

  const submit = async (payload: EventInput) => {
    const res =
      mode === 'create'
        ? await api.createEvent(payload)
        : await api.updateEvent(event!.id, payload);
    toast('success', mode === 'create' ? 'Событие добавлено' : 'Событие обновлено');
    onSaved(res.event);
    onClose();
  };

  const save = async () => {
    if (readOnly) return;
    setError(null);
    if (!title.trim()) {
      setError('Укажите название события');
      return;
    }
    if (!departmentId) {
      setError('Выберите департамент');
      return;
    }
    if (!date) {
      setError('Укажите дату');
      return;
    }
    if (!time) {
      setError('Укажите время начала');
      return;
    }
    if (duration < 15 || duration > 1440) {
      setError('Длительность должна быть от 15 минут до 24 часов');
      return;
    }
    if (projectUrl.trim() && !/^https?:\/\//i.test(projectUrl.trim())) {
      setError('Ссылка должна начинаться с http:// или https://');
      return;
    }
    const payload: EventInput = {
      title: title.trim(),
      departmentId,
      startDate: date,
      startTime: time,
      durationMinutes: duration,
      projectUrl: projectUrl.trim(),
      notes: notes.trim(),
      impactDepartmentIds: [...impacts],
    };
    setBusy(true);
    try {
      // Проверяем пересечения при создании, а также при изменении времени
      // (или департамента) существующего события. Правка только названия,
      // ссылки или примечания предупреждений не вызывает.
      const timeOrDeptChanged =
        mode === 'edit' && event && start
          ? departmentId !== event.department.id ||
            date !== start.date ||
            time !== start.time ||
            duration !== event.durationMinutes
          : false;
      if (mode === 'create' || timeOrDeptChanged) {
        const { conflicts: found } = await api.eventConflicts({
          departmentId: payload.departmentId,
          startDate: payload.startDate,
          startTime: payload.startTime,
          durationMinutes: payload.durationMinutes,
          ...(mode === 'edit' && event ? { excludeEventId: event.id } : {}),
        });
        if (found.length > 0) {
          setPendingPayload(payload);
          setConflicts(found);
          return;
        }
      }
      await submit(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить событие');
    } finally {
      setBusy(false);
    }
  };

  const addDespiteConflicts = async () => {
    if (!pendingPayload) return;
    setBusy(true);
    try {
      await submit(pendingPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить событие');
      setConflicts(null);
      setPendingPayload(null);
    } finally {
      setBusy(false);
    }
  };

  const cancelConflicts = () => {
    setConflicts(null);
    setPendingPayload(null);
  };

  const remove = async () => {
    if (!event) return;
    setBusy(true);
    try {
      await api.deleteEvent(event.id);
      toast('success', 'Событие удалено');
      onDeleted(event.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось удалить событие');
      setBusy(false);
    }
  };

  const weekday = date ? WEEKDAYS_FULL[weekdayIndex(date)] : '';
  const conflictDept =
    departments.find((d) => d.id === pendingPayload?.departmentId) ?? selectedDept;

  return (
    <>
    <Modal
      title={mode === 'create' ? 'Новое событие' : readOnly ? 'Событие' : 'Редактирование события'}
      subtitle={date ? `${dayLabel(date)}, ${weekday}` : undefined}
      headerError={error}
      onClose={onClose}
      size="lg"
      footer={
        <>
          {mode === 'edit' && !readOnly && (
            <button
              type="button"
              className="btn btn-ghost btn-danger-text"
              onClick={() => setConfirmDelete(true)}
              disabled={busy}
            >
              <Icon name="trash" size={16} />
              Удалить
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {readOnly ? 'Закрыть' : 'Отмена'}
          </button>
          {!readOnly && (
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
              {busy ? 'Сохраняем…' : mode === 'create' ? 'Добавить' : 'Сохранить'}
            </button>
          )}
        </>
      }
    >
      {readOnly && (
        <div className="notice notice-info">
          <Icon name="info" size={16} />
          <span>
            Событие принадлежит департаменту «{event?.department.name}». Переносить и редактировать
            его могут только участники этого департамента и администратор.
          </span>
        </div>
      )}

      {allowedDepartments.length === 0 && mode === 'create' && (
        <div className="notice notice-warn">
          <Icon name="alert-triangle" size={16} />
          <span>Вы не состоите ни в одном департаменте — создание событий недоступно.</span>
        </div>
      )}

      <div className="form-grid">
        <Field label="Название для отображения" required>
          <input
            className="input"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Релиз сайта 5.14.0"
            disabled={readOnly}
            autoFocus={mode === 'create'}
          />
        </Field>

        <div className="form-row form-row-2">
          <Field label="Департамент" required>
            <select
              className="input"
              value={departmentId || ''}
              onChange={(e) => {
                const id = Number(e.target.value);
                setDepartmentId(id);
                setImpacts((prev) => {
                  const next = new Set(prev);
                  next.delete(id);
                  return next;
                });
              }}
              disabled={readOnly}
            >
              {allowedDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
              {allowedDepartments.length === 0 && <option value="">—</option>}
            </select>
          </Field>

          <Field label="Длительность обновления" hint="По умолчанию — 1 час">
            <div className="duration-row">
              <div className="duration-presets">
                {DURATION_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`chip ${duration === d ? 'is-active' : ''}`}
                    onClick={() => setDuration(d)}
                    disabled={readOnly}
                  >
                    {d < 60 ? `${d} мин` : `${d / 60} ч`}
                  </button>
                ))}
              </div>
              <input
                className="input input-compact"
                type="number"
                min={15}
                max={1440}
                step={5}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                disabled={readOnly}
                aria-label="Длительность в минутах"
              />
            </div>
          </Field>
        </div>

        <div className="form-row form-row-2">
          <Field label="Дата" required>
            <div className="date-field">
              <input
                className="input date-display"
                value={date ? `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}` : ''}
                placeholder="ДД.ММ.ГГГГ"
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                disabled={readOnly}
              />
              <span className="date-icon" aria-hidden="true">
                <Icon name="calendar" size={16} />
              </span>
              <input
                className="date-native"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={readOnly}
                aria-label="Дата события"
              />
            </div>
          </Field>
          <Field
            label="Время начала"
            required
            hint={
              startMinutes !== null
                ? `Окно обновления: ${hhmm(startMinutes)}–${endLabel}${
                    finishesNextDay ? ' (следующий день)' : ''
                  }`
                : undefined
            }
          >
            <div className="time-selects">
              <select
                className="input time-part"
                value={time.slice(0, 2)}
                onChange={(e) => setTime(`${e.target.value}:${time.slice(3, 5) || '00'}`)}
                disabled={readOnly}
                aria-label="Часы (24-часовой формат)"
              >
                {HOUR_OPTIONS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
              <span className="time-sep">:</span>
              <select
                className="input time-part"
                value={time.slice(3, 5)}
                onChange={(e) => setTime(`${time.slice(0, 2)}:${e.target.value}`)}
                disabled={readOnly}
                aria-label="Минуты"
              >
                {MINUTE_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <span className="time-format">24 ч</span>
            </div>
          </Field>
        </div>

        <Field
          label="Влияет на департаменты"
          hint="Отметьте департаменты, которых коснётся релиз. Они увидят событие в календаре."
        >
          <div className="impact-list">
            {departments.map((d) => {
              const active = impacts.has(d.id);
              const disabled = readOnly || d.id === departmentId;
              return (
                <button
                  key={d.id}
                  type="button"
                  className={`impact-chip ${active ? 'is-active' : ''}`}
                  style={
                    active
                      ? { background: withAlpha(d.color, 0.12), borderColor: withAlpha(d.color, 0.5) }
                      : undefined
                  }
                  onClick={() => toggleImpact(d.id)}
                  disabled={disabled}
                  title={d.name}
                >
                  <DeptBadge dept={d} size={18} />
                  <span>{d.name}</span>
                  {active && <Icon name="check" size={14} />}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Ссылка на карточку в системе управления проектами">
          <div className="input-with-icon">
            <Icon name="link" size={16} />
            <input
              className="input"
              value={projectUrl}
              onChange={(e) => setProjectUrl(e.target.value)}
              placeholder="https://focalboard.company.local/board/.../card/..."
              disabled={readOnly}
            />
          </div>
        </Field>

        <Field label="Примечание">
          <textarea
            className="input textarea"
            rows={3}
            value={notes}
            maxLength={2000}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Особенности релиза, окно простоя, ответственный…"
            disabled={readOnly}
          />
        </Field>
      </div>

      {selectedDept && (
        <div className="event-preview">
          <span className="event-preview-label">Предпросмотр</span>
          <div
            className="event-preview-card"
            style={{
              background: withAlpha(selectedDept.color, 0.1),
              borderLeftColor: selectedDept.color,
            }}
          >
            <div className="event-preview-title">{title || 'Название события'}</div>
            <div className="event-preview-meta">
              <DeptBadge dept={selectedDept} size={16} />
              {selectedDept.name} · {date ? dayLabel(date) : 'дата'} ·{' '}
              {startMinutes !== null ? `${hhmm(startMinutes)}–${endLabel}` : time}
            </div>
          </div>
        </div>
      )}

      {confirmDelete && event && (
        <div className="delete-confirm" role="alertdialog" aria-label="Подтверждение удаления">
          <div>
            <strong>Удалить событие «{event.title}»?</strong>
            <p>Оно исчезнет из календаря. Действие нельзя отменить.</p>
          </div>
          <div className="delete-confirm-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setConfirmDelete(false)}
              disabled={busy}
            >
              Отмена
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={remove} disabled={busy}>
              {busy ? 'Удаляем…' : 'Да, удалить'}
            </button>
          </div>
        </div>
      )}
    </Modal>

      {conflicts && conflicts.length > 0 && pendingPayload && (
        <ConflictDialog
          conflicts={conflicts}
          department={conflictDept}
          date={pendingPayload.startDate}
          startTime={pendingPayload.startTime}
          durationMinutes={pendingPayload.durationMinutes}
          cancelLabel={mode === 'create' ? 'Изменить время' : 'Вернуться'}
          confirmLabel={
            user.role === 'admin'
              ? mode === 'create'
                ? 'Добавить всё равно'
                : 'Сохранить всё равно'
              : undefined
          }
          restrictionNote={
            user.role === 'admin'
              ? undefined
              : mode === 'create'
                ? 'Создать событие на это время, несмотря на пересечение, может только администратор.'
                : 'Сохранить событие на это время, несмотря на пересечение, может только администратор.'
          }
          busyLabel={mode === 'create' ? 'Добавляем…' : 'Сохраняем…'}
          busy={busy}
          onCancel={cancelConflicts}
          onConfirm={addDespiteConflicts}
        />
      )}
    </>
  );
}
