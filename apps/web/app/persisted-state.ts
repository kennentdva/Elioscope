'use client';

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';

const PREFIX = 'elioscope.ui.';

export function readPersisted<T>(key: string, fallback: T, validate?: (value: unknown) => value is T): T {
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (validate) return validate(parsed) ? parsed : fallback;
    if (typeof fallback === 'object' && fallback !== null && !Array.isArray(fallback)) {
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fallback;
      return { ...fallback, ...(parsed as Record<string, unknown>) } as T;
    }
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    return typeof parsed === typeof fallback ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Key of a value kept per build (`eq.sort.<build>`); the shared key without a build. */
export const scopedKey = (key: string, scope: string | undefined) => (scope ? `${key}.${scope}` : key);

/**
 * A value kept per build. A build with nothing of its own falls back to the shared value under
 * `key` (where it lived before it was per build), so nobody loses their filters on updating.
 */
export function readScoped<T>(key: string, scope: string | undefined, fallback: T, validate?: (value: unknown) => value is T): T {
  const shared = readPersisted(key, fallback, validate);
  return scope ? readPersisted(scopedKey(key, scope), shared, validate) : shared;
}

export function writePersisted<T>(key: string, value: T): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore storage quota or private-mode errors */
  }
}

/**
 * Like `useState`, but persisted in `localStorage` so switching tabs or closing the app
 * never wipes the player's filters, search queries, sort order or module preferences.
 */
export function usePersistedState<T>(
  key: string,
  initialValue: T,
  validate?: (value: unknown) => value is T,
  /** Keeps the value per build (or other scope); see `readScoped`. */
  scope?: string,
): [T, Dispatch<SetStateAction<T>>] {
  // Start with `initialValue` so SSR/static HTML matches the first client render (avoids React #418).
  const [value, setValue] = useState<T>(initialValue);
  const hydrated = useRef(false);
  const initialRef = useRef(initialValue);
  const validateRef = useRef(validate);
  validateRef.current = validate;

  // Right after loading (or switching build) the value in state still belongs to the previous
  // key: skip that one write so it never lands under the new key.
  const justLoaded = useRef(false);

  useEffect(() => {
    const saved = readScoped(key, scope, initialRef.current, validateRef.current);
    hydrated.current = true;
    justLoaded.current = true;
    setValue(saved);
  }, [key, scope]);

  useEffect(() => {
    if (!hydrated.current) return;
    if (justLoaded.current) { justLoaded.current = false; return; }
    writePersisted(scopedKey(key, scope), value);
  }, [key, scope, value]);

  return [value, setValue];
}
