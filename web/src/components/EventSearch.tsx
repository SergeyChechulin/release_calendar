import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';
import { DeptBadge } from './ui';
import { api } from '../lib/api';
import { endTime, hhmm, humanDate, parseStart } from '../lib/dates';
import type { EventItem } from '../types';

interface EventSearchProps {
  onSelect: (event: EventItem) => void;
}

const normalize = (value: string) => value.toLocaleLowerCase('ru').replace(/ё/g, 'е');

function MatchText({ text, query }: { text: string; query: string }) {
  const index = normalize(text).indexOf(normalize(query));
  if (!query || index === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}

/** Короткий фрагмент поля (ссылки или комментария), в котором нашлось совпадение. */
function matchedSnippet(
  event: EventItem,
  query: string
): { label: string; text: string } | null {
  const needle = normalize(query);
  if (normalize(event.title).includes(needle)) return null;
  const fields: { label: string; text: string | null }[] = [
    { label: 'Ссылка', text: event.projectUrl },
    { label: 'Комментарий', text: event.notes },
  ];
  for (const field of fields) {
    if (!field.text) continue;
    const idx = normalize(field.text).indexOf(needle);
    if (idx === -1) continue;
    const start = Math.max(0, idx - 36);
    const end = Math.min(field.text.length, idx + query.length + 36);
    const text = `${start > 0 ? '…' : ''}${field.text.slice(start, end)}${
      end < field.text.length ? '…' : ''
    }`;
    return { label: field.label, text };
  }
  return null;
}

/** Поле сквозного поиска событий по названию, ссылке и комментарию. */
export function EventSearch({ onSelect }: EventSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<EventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const sequenceRef = useRef(0);

  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) {
      sequenceRef.current += 1;
      setResults([]);
      setTotal(0);
      setOpen(false);
      setLoading(false);
      setError(null);
      setActiveIndex(-1);
      return;
    }
    const seq = ++sequenceRef.current;
    setLoading(true);
    setError(null);
    setResults([]);
    setTotal(0);
    setActiveIndex(-1);
    setOpen(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.searchEvents(trimmed);
        if (seq !== sequenceRef.current) return;
        setResults(res.events);
        setTotal(res.total);
        setActiveIndex(res.events.length > 0 ? 0 : -1);
      } catch (err) {
        if (seq !== sequenceRef.current) return;
        setError(err instanceof Error ? err.message : 'Не удалось выполнить поиск');
        setResults([]);
        setTotal(0);
      } finally {
        if (seq === sequenceRef.current) setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [trimmed]);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const choose = (event: EventItem) => {
    onSelect(event);
    setQuery('');
    setResults([]);
    setTotal(0);
    setOpen(false);
    setActiveIndex(-1);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (results.length ? (i + 1) % results.length : -1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : -1));
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && results[activeIndex]) {
        e.preventDefault();
        choose(results[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="search-wrap">
      <span className="search-label">
        <Icon name="search" size={14} />
        Поиск по событиям
      </span>
      <div className="search-box" ref={rootRef}>
        <Icon name="search" size={17} className="search-icon" />
        <input
          className="search-input"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (trimmed) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder="Название, ссылка или комментарий…"
          aria-label="Поиск событий по названию, ссылке и комментарию"
          role="combobox"
          aria-expanded={open}
          aria-controls="event-search-results"
          aria-autocomplete="list"
          autoComplete="off"
        />
        {loading && <span className="spinner search-spinner" />}
        {query && (
          <button
            type="button"
            className="search-clear"
            onClick={() => {
              setQuery('');
              setOpen(false);
            }}
            aria-label="Очистить поиск"
            title="Очистить поиск"
          >
            <Icon name="x" size={14} />
          </button>
        )}

        {open && (
          <div className="search-dropdown" id="event-search-results" role="listbox">
            {error && <div className="search-empty">{error}</div>}
            {!error && loading && <div className="search-empty">Ищем…</div>}
            {!error && !loading && results.length === 0 && (
              <div className="search-empty">Ничего не найдено</div>
            )}
            {!error &&
              results.map((ev, index) => {
                const st = parseStart(ev.startAt);
                const snippet = matchedSnippet(ev, trimmed);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`search-item ${index === activeIndex ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(ev)}
                  >
                    <DeptBadge dept={ev.department} size={22} />
                    <span className="search-item-main">
                      <span className="search-item-title">
                        <MatchText text={ev.title} query={trimmed} />
                      </span>
                      <span className="search-item-meta">
                        {humanDate(st.date)}, {hhmm(st.minutes)}–
                        {endTime(st.minutes, ev.durationMinutes)} · {ev.department.name}
                      </span>
                      {snippet && (
                        <span className="search-item-snippet">
                          <em>{snippet.label}:</em>{' '}
                          <MatchText text={snippet.text} query={trimmed} />
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            {!error && total > results.length && (
              <div className="search-more">
                Показаны первые {results.length} из {total} — уточните запрос
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
