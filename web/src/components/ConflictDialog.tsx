import { Icon } from './Icons';
import { DeptBadge, Modal } from './ui';
import { dayLabel, endTime, hhmm, parseStart } from '../lib/dates';
import type { DeptRef, EventItem } from '../types';

interface ConflictDialogProps {
  conflicts: EventItem[];
  department: DeptRef | null;
  date: string;
  startTime: string;
  durationMinutes: number;
  cancelLabel: string;
  confirmLabel?: string;
  restrictionNote?: string;
  busy?: boolean;
  busyLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Информационное окно о пересечении с событиями, влияющими на департамент. */
export function ConflictDialog({
  conflicts,
  department,
  date,
  startTime,
  durationMinutes,
  cancelLabel,
  confirmLabel,
  restrictionNote,
  busy,
  busyLabel = 'Сохраняем…',
  onCancel,
  onConfirm,
}: ConflictDialogProps) {
  const [hours, minutes] = startTime.split(':').map(Number);
  const endLabel = endTime(hours * 60 + minutes, durationMinutes);

  return (
    <Modal
      title="На это время уже есть события"
      subtitle={
        department ? `Они могут повлиять на департамент «${department.name}»` : undefined
      }
      onClose={onCancel}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          {confirmLabel && (
            <>
              <span className="spacer" />
              <button
                type="button"
                className="btn btn-primary"
                onClick={onConfirm}
                disabled={busy}
              >
                {busy ? busyLabel : confirmLabel}
              </button>
            </>
          )}
        </>
      }
    >
      <div className="notice notice-warn">
        <Icon name="alert-triangle" size={16} />
        <span>
          На выбранное время ({date ? dayLabel(date) : 'дата'}, {startTime}–{endLabel}) уже
          запланированы события, которые могут повлиять на департамент «
          {department?.name ?? '—'}». Проверьте, нет ли конфликта, или измените время.
        </span>
      </div>
      {restrictionNote && (
        <div className="notice notice-info" style={{ marginTop: 8 }}>
          <Icon name="info" size={16} />
          <span>{restrictionNote}</span>
        </div>
      )}
      <ul className="conflict-list">
        {conflicts.map((c) => {
          const st = parseStart(c.startAt);
          return (
            <li
              key={c.id}
              className="conflict-item"
              style={{ borderLeftColor: c.department.color }}
            >
              <div className="conflict-main">
                <DeptBadge dept={c.department} size={22} />
                <div className="conflict-text">
                  <div className="conflict-title">{c.title}</div>
                  <div className="conflict-meta">
                    {dayLabel(st.date)}, {hhmm(st.minutes)}–
                    {endTime(st.minutes, c.durationMinutes)} · {c.department.name}
                  </div>
                </div>
              </div>
              {c.impacts.length > 0 && (
                <div className="conflict-impacts">
                  <span>Влияет на:</span>
                  {c.impacts.map((d) => (
                    <DeptBadge key={d.id} dept={d} size={16} />
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
