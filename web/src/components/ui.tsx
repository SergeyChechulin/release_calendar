import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, withAlpha } from './Icons';
import { initials } from '../lib/dates';
import type { DeptRef } from '../types';

/* Окна могут открываться друг поверх друга (например, событие и предупреждение
   о пересечении): Escape должен закрывать только верхнее. */
let modalIdSeq = 0;
const modalStack: number[] = [];

/* ---------------- Department visuals ---------------- */

export function DeptBadge({
  dept,
  size = 24,
  className = '',
}: {
  dept: DeptRef;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`dept-badge ${className}`}
      style={{
        width: size,
        height: size,
        background: withAlpha(dept.color, 0.14),
        color: dept.color,
      }}
      title={dept.name}
    >
      <Icon name={dept.icon} size={Math.round(size * 0.62)} strokeWidth={2} />
    </span>
  );
}

export function DeptChip({
  dept,
  active,
  onClick,
  size = 'md',
  muted,
}: {
  dept: DeptRef;
  active?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md';
  muted?: boolean;
}) {
  const cls = `dept-chip ${size === 'sm' ? 'dept-chip-sm' : ''} ${active ? 'is-active' : ''} ${
    muted ? 'is-muted' : ''
  }`;
  const content = (
    <>
      <DeptBadge dept={dept} size={size === 'sm' ? 18 : 22} />
      <span className="dept-chip-name">{dept.name}</span>
    </>
  );
  if (!onClick) {
    return (
      <span className={cls} title={dept.name}>
        {content}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      onClick={onClick}
      title={dept.name}
      aria-pressed={active}
      style={
        active
          ? {
              borderColor: withAlpha(dept.color, 0.45),
              background: withAlpha(dept.color, 0.08),
            }
          : undefined
      }
    >
      {content}
    </button>
  );
}

export function Avatar({
  name,
  size = 30,
  tone,
}: {
  name: string;
  size?: number;
  tone?: string;
}) {
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.36),
        background: tone ? withAlpha(tone, 0.16) : undefined,
        color: tone || undefined,
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/* ---------------- Modal ---------------- */

export function Modal({
  title,
  subtitle,
  headerError,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string;
  subtitle?: string;
  headerError?: string | null;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const idRef = useRef(0);
  if (idRef.current === 0) idRef.current = ++modalIdSeq;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const id = idRef.current;
    modalStack.push(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalStack[modalStack.length - 1] === id) {
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      const idx = modalStack.indexOf(id);
      if (idx !== -1) modalStack.splice(idx, 1);
      document.body.style.overflow = prev;
    };
  }, []);

  return createPortal(
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <div className="modal-head-text">
            <h2 className="modal-title">{title}</h2>
            {subtitle && <p className="modal-subtitle">{subtitle}</p>}
          </div>
          {headerError && (
            <div className="modal-header-error" role="alert">
              <Icon name="alert-triangle" size={15} />
              <span>{headerError}</span>
            </div>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Удалить',
  danger = true,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Отмена
          </button>
          <button
            type="button"
            className={danger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Подождите…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="confirm-text">{message}</div>
    </Modal>
  );
}

/* ---------------- Toasts ---------------- */

type ToastKind = 'success' | 'error' | 'info';
type ToastItem = { id: number; kind: ToastKind; text: string };

const ToastContext = createContext<(kind: ToastKind, text: string) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastHost({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((kind: ToastKind, text: string) => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, kind, text }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {createPortal(
        <div className="toast-host" role="status" aria-live="polite">
          {items.map((t) => (
            <div key={t.id} className={`toast toast-${t.kind}`}>
              <Icon
                name={t.kind === 'error' ? 'alert-triangle' : t.kind === 'success' ? 'check' : 'info'}
                size={16}
              />
              <span>{t.text}</span>
            </div>
          ))}
        </div>,
        document.body
      )}
    </ToastContext.Provider>
  );
}

/* ---------------- Form helpers ---------------- */

export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <span className="field-label">
        {label}
        {required && <em className="req"> *</em>}
      </span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function EmptyState({
  icon = 'calendar',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={26} />
      </span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
