'use client';

import { useEffect, useState, type ReactNode } from 'react';

export function Stat({
  icon,
  label,
  value,
  detail,
  wide,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  wide?: boolean;
}) {
  return (
    <div className={wide ? 'stat stat-wide' : 'stat'}>
      <div className="stat-label">{icon}<span>{label}</span></div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

export function NumberField({
  label,
  value,
  change,
  min = 0,
  max,
  placeholder,
  allowEmpty = false,
}: {
  label: string;
  value: number | null;
  change: (value: number | null) => void;
  min?: number;
  max: number;
  placeholder?: string;
  allowEmpty?: boolean;
}) {
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(value === null ? '' : String(value));
  }, [focused, value]);

  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onChange={event => {
          const raw = event.target.value;
          setDraft(raw);
          if (raw.trim() === '') {
            if (allowEmpty) change(null);
            return;
          }
          const parsed = Number(raw);
          if (Number.isInteger(parsed)) {
            change(Math.min(max, Math.max(min, parsed)));
          }
        }}
        onBlur={() => {
          setFocused(false);
          if (draft.trim() === '') {
            if (allowEmpty) {
              change(null);
              setDraft('');
            } else {
              const fallback = value === null ? min : Math.min(max, Math.max(min, value));
              change(fallback);
              setDraft(String(fallback));
            }
            return;
          }
          const parsed = Number(draft);
          const next = Number.isFinite(parsed)
            ? Math.min(max, Math.max(min, Math.trunc(parsed)))
            : (value ?? min);
          change(next);
          setDraft(String(next));
        }}
      />
    </label>
  );
}

export function OwnedInput({
  label,
  value,
  max = 99,
  change,
}: {
  label: string;
  value: number;
  max?: number;
  change: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [focused, value]);

  return (
    <label className="owned">
      <span>Copias</span>
      <input
        aria-label={label}
        type="number"
        min={0}
        max={max}
        value={draft}
        onFocus={() => setFocused(true)}
        onChange={event => {
          const raw = event.target.value;
          setDraft(raw);
          const parsed = Number(raw);
          if (raw.trim() !== '' && Number.isInteger(parsed)) {
            change(Math.max(0, Math.min(max, parsed)));
          }
        }}
        onBlur={() => {
          setFocused(false);
          const parsed = Number(draft);
          const next = draft.trim() !== '' && Number.isFinite(parsed)
            ? Math.max(0, Math.min(max, Math.trunc(parsed)))
            : 0;
          change(next);
          setDraft(String(next));
        }}
      />
    </label>
  );
}
