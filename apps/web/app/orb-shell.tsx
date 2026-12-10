'use client';

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

/** Elioscope's mark: an isometric battle cell (Eliatrope cube) with a lens on top. */
export function EliaCube({ size = 24 }: { size?: number }) {
  return (
    <svg className="elia-cube" width={size} height={size} viewBox="0 0 256 256" aria-hidden="true">
      <path fill="#e2b25a" fillRule="evenodd" d="M128 22 L220 75 L128 128 L36 75 Z M128 51 A46 26.5 0 1 0 128 104 A46 26.5 0 1 0 128 51 Z" />
      <path fill="#2a2018" d="M128 51 A46 26.5 0 1 0 128 104 A46 26.5 0 1 0 128 51 Z" />
      <ellipse cx="128" cy="77.5" rx="17" ry="9.8" fill="#4fd1c0" />
      <path fill="#b07d3a" d="M30 86 L122 139 L122 240 L30 187 Z" />
      <path fill="#7a5428" d="M226 86 L134 139 L134 240 L226 187 Z" />
    </svg>
  );
}

export type ShellMode = 'orb' | 'menu' | 'panel';

export type ShellSection = {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: number;
};

type OrbProps = {
  /** Brief flash after a reader read in Wakfu: recognised (ok) or an item box it could not match (miss). */
  pulse?: 'ok' | 'miss';
  /** Market scan under way: pages read («12/54»), readable over Wakfu with one screen. */
  badge?: string;
  /** A fight is being read right now: the ring pulses. */
  live?: boolean;
  /** Something needs a look (an update): a gold dot. */
  alert?: boolean;
  size?: number;
  title?: string;
  /** Desktop only: dragging the orb moves the window. */
  draggable?: boolean;
  onActivate: () => void;
  onContextMenu?: () => void;
};

type DragWindow = { startDragging?: () => Promise<void> };

function currentWindow(): DragWindow | null {
  if (typeof window === 'undefined') return null;
  const tauri = (window as unknown as { __TAURI__?: { window?: { getCurrentWindow?: () => DragWindow } } }).__TAURI__;
  return tauri?.window?.getCurrentWindow?.() ?? null;
}

/** The round button: a click opens, a drag moves the window (desktop). */
export function Orb({ live, alert, pulse, badge, size = 56, title = 'Elioscope', draggable, onActivate, onContextMenu }: OrbProps) {
  const press = useRef<{ x: number; y: number; dragged: boolean } | null>(null);

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    press.current = { x: event.screenX, y: event.screenY, dragged: false };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = press.current;
    if (!draggable || !start || start.dragged || (event.buttons & 1) === 0) return;
    if (Math.abs(event.screenX - start.x) + Math.abs(event.screenY - start.y) < 5) return;
    start.dragged = true;
    void currentWindow()?.startDragging?.();
  }

  function onClick() {
    const dragged = press.current?.dragged;
    press.current = null;
    if (!dragged) onActivate();
  }

  return (
    <button
      type="button"
      className={`orb${live ? ' live' : ''}${pulse ? ` read ${pulse}` : ''}`}
      style={{ '--orb': `${size}px` } as CSSProperties}
      title={title}
      aria-label={title}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onClick={onClick}
      onContextMenu={onContextMenu ? event => { event.preventDefault(); onContextMenu(); } : undefined}
    >
      <span className="orb-core"><EliaCube size={Math.round(size * 0.56)} /></span>
      {alert && <span className="orb-alert" aria-hidden="true" />}
      {badge && <span className="orb-badge" aria-hidden="true">{badge}</span>}
      {pulse && <span className="orb-flag" aria-hidden="true">{pulse === 'ok' ? '✓' : '?'}</span>}
    </button>
  );
}

type RadialProps = {
  sections: ShellSection[];
  active?: string;
  live?: boolean;
  alert?: boolean;
  /** Desktop: the window is the menu. Web: it floats over the page. */
  floating?: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
  /** A task going on (the market scan): its state and buttons under the orb. */
  task?: { label: string; actions: { label: string; icon: ReactNode; onClick: () => void }[] };
};

/** Sections around the orb; the orb in the centre closes the menu. */
export function RadialMenu({ sections, active, live, alert, floating, onPick, onClose: close, task }: RadialProps) {
  // The sections fold back into the orb before the menu goes away (a pick opens at once).
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const onClose = useRef(() => {});
  onClose.current = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(close, still ? 0 : 170);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose.current(); };
    // On the desktop the menu is its own small window: clicking elsewhere closes it.
    const onBlur = () => { if (!floating) onClose.current(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, [floating]);

  const radius = 112;
  const menu = (
    <nav className={closing ? 'radial closing' : 'radial'} aria-label="Secciones de Elioscope">
      {sections.map((section, index) => {
        const angle = -Math.PI / 2 + (index * 2 * Math.PI) / sections.length;
        const style = {
          '--x': `${Math.round(Math.cos(angle) * radius)}px`,
          '--y': `${Math.round(Math.sin(angle) * radius)}px`,
          '--delay': `${index * 25}ms`,
        } as CSSProperties;
        return (
          <button
            key={section.id}
            type="button"
            className={`radial-item${section.id === active ? ' active' : ''}`}
            style={style}
            onClick={() => onPick(section.id)}
            title={section.label}
          >
            <span className="radial-icon">{section.icon}</span>
            <span className="radial-label">{section.label}</span>
            {section.badge ? <span className="radial-badge">{section.badge}</span> : null}
          </button>
        );
      })}
      <div className="radial-center">
        <Orb live={live} alert={alert} size={64} title="Cerrar menú" onActivate={() => onClose.current()} />
      </div>
      {task && <div className="radial-task" role="group" aria-label={task.label}>
        <span>{task.label}</span>
        {task.actions.map(action => <button key={action.label} type="button" title={action.label} aria-label={action.label} onClick={action.onClick}>{action.icon}</button>)}
      </div>}
    </nav>
  );

  if (!floating) return <div className="radial-window">{menu}</div>;
  return (
    <div className="radial-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose.current(); }}>
      {menu}
    </div>
  );
}
