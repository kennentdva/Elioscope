'use client';

import { Cloud, CloudOff, LogOut, RefreshCw, User, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Workspace } from './builder-data';
import {
  CloudConflictError,
  fetchCloudWorkspace,
  loadStoredSession,
  saveCloudWorkspace,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  type CloudSession,
} from './cloud-sync';
import {
  decideSyncAction,
  validateCredentials,
  workspaceFingerprint,
  workspaceStats,
} from './cloud-sync-logic';

type SyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'error';

interface CloudAccountProps {
  workspace: Workspace;
  ready: boolean;
  onReplaceWorkspace: (next: Workspace) => Promise<void>;
  onStatus: (message: string) => void;
}

/**
 * Optional cloud account button & modal for Elioscope Web.
 * Players can use the app 100% locally without signing in, or sign in with a
 * simple email/password account to sync builds, characters and jobs across browsers.
 */
export function CloudAccount({ workspace, ready, onReplaceWorkspace, onStatus }: CloudAccountProps) {
  const [session, setSession] = useState<CloudSession | null>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [conflictRemote, setConflictRemote] = useState<{ workspace: Workspace; updatedAt: string } | null>(null);

  const lastSyncedFpRef = useRef<string>('');
  // The cloud's `updated_at` this browser last saw: saves only land on that version (null: no row yet).
  const remoteVersionRef = useRef<string | null>(null);
  // Saves run one after another, so two never race and each sends the latest workspace.
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const conflictRef = useRef(false);
  conflictRef.current = syncStatus === 'conflict';
  const initialSyncDoneRef = useRef(false);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  useEffect(() => {
    setSession(loadStoredSession());
  }, []);

  const syncWithCloud = useCallback(
    async (activeSession: CloudSession, quiet = false, retried = false): Promise<void> => {
      setSyncStatus('syncing');
      setError('');
      try {
        const { session: fresh, record } = await fetchCloudWorkspace(activeSession);
        setSession(fresh);
        remoteVersionRef.current = record?.updatedAt ?? null;
        const current = workspaceRef.current;
        const action = decideSyncAction(current, record?.workspace ?? null);

        if (action === 'upload') {
          const saved = await saveCloudWorkspace(fresh, current, remoteVersionRef.current);
          remoteVersionRef.current = saved.updatedAt;
          setSession(saved.session);
          lastSyncedFpRef.current = workspaceFingerprint(current);
          setLastSyncedAt(saved.updatedAt);
          setSyncStatus('synced');
          setConflictRemote(null);
          if (!quiet) onStatus('Tus datos se guardaron en tu cuenta en la nube.');
        } else if (action === 'download' && record) {
          lastSyncedFpRef.current = workspaceFingerprint(record.workspace);
          await onReplaceWorkspace(record.workspace);
          setLastSyncedAt(record.updatedAt);
          setSyncStatus('synced');
          setConflictRemote(null);
          if (!quiet) onStatus('Datos cargados desde tu cuenta en la nube.');
        } else if (action === 'in_sync') {
          lastSyncedFpRef.current = workspaceFingerprint(current);
          setLastSyncedAt(record?.updatedAt ?? new Date().toISOString());
          setSyncStatus('synced');
          setConflictRemote(null);
        } else if (record) {
          setConflictRemote(record);
          setSyncStatus('conflict');
          setOpen(true);
        }
      } catch (err) {
        if (err instanceof CloudConflictError && !retried) {
          // Another device saved between our read and our write: read again and decide.
          await syncWithCloud(activeSession, quiet, true);
          return;
        }
        const msg = err instanceof Error ? err.message : 'No se pudo sincronizar con la nube.';
        setError(msg);
        setSyncStatus('error');
      }
    },
    [onReplaceWorkspace, onStatus],
  );

  // Sync once on page load when a stored session exists.
  useEffect(() => {
    if (!ready || !session || initialSyncDoneRef.current) return;
    initialSyncDoneRef.current = true;
    void syncWithCloud(session, true);
  }, [ready, session, syncWithCloud]);

  // Debounced auto-save when the signed-in player edits their workspace. It only reruns when the
  // data changes: a failed save waits for the next edit instead of retrying every few seconds.
  const currentFp = useMemo(() => (ready ? workspaceFingerprint(workspace) : ''), [ready, workspace]);
  useEffect(() => {
    if (!ready || !session || conflictRef.current || !initialSyncDoneRef.current) return;
    if (!currentFp || currentFp === lastSyncedFpRef.current) return;
    const timer = window.setTimeout(() => {
      saveChainRef.current = saveChainRef.current.then(async () => {
        const snapshot = workspaceRef.current;
        const fp = workspaceFingerprint(snapshot);
        if (conflictRef.current || fp === lastSyncedFpRef.current) return;
        setSyncStatus('syncing');
        try {
          const saved = await saveCloudWorkspace(session, snapshot, remoteVersionRef.current);
          remoteVersionRef.current = saved.updatedAt;
          setSession(saved.session);
          lastSyncedFpRef.current = fp;
          setLastSyncedAt(saved.updatedAt);
          setSyncStatus('synced');
          setError('');
        } catch (err) {
          if (err instanceof CloudConflictError) {
            await syncWithCloud(session, true);
            return;
          }
          setError(err instanceof Error ? err.message : 'No se pudo guardar en la nube.');
          setSyncStatus('error');
        }
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [ready, session, currentFp, syncWithCloud]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const validation = validateCredentials(email, password, mode);
    if (validation) {
      setError(validation);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'login') {
        const nextSession = await signInWithEmail(email, password);
        setSession(nextSession);
        setPassword('');
        initialSyncDoneRef.current = true;
        await syncWithCloud(nextSession, false);
      } else {
        const res = await signUpWithEmail(email, password);
        setPassword('');
        if (res.session) {
          setSession(res.session);
          initialSyncDoneRef.current = true;
          await syncWithCloud(res.session, false);
        } else if (res.needsEmailConfirm) {
          setNotice('Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.');
          setMode('login');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  async function resolveWithCloud() {
    if (!conflictRemote) return;
    setBusy(true);
    try {
      lastSyncedFpRef.current = workspaceFingerprint(conflictRemote.workspace);
      remoteVersionRef.current = conflictRemote.updatedAt;
      await onReplaceWorkspace(conflictRemote.workspace);
      setLastSyncedAt(conflictRemote.updatedAt);
      setConflictRemote(null);
      setSyncStatus('synced');
      setOpen(false);
      onStatus('Se cargaron tus datos desde la nube.');
    } finally {
      setBusy(false);
    }
  }

  async function resolveWithLocal() {
    if (!session) return;
    setBusy(true);
    setError('');
    try {
      // The player chose this browser's copy: overwrite whatever the cloud holds.
      const saved = await saveCloudWorkspace(session, workspaceRef.current, 'force');
      remoteVersionRef.current = saved.updatedAt;
      setSession(saved.session);
      lastSyncedFpRef.current = workspaceFingerprint(workspaceRef.current);
      setLastSyncedAt(saved.updatedAt);
      setConflictRemote(null);
      setSyncStatus('synced');
      setOpen(false);
      onStatus('Se guardaron los datos de este navegador en la nube.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir el respaldo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    try {
      await signOutCloud(session);
      setSession(null);
      setConflictRemote(null);
      setSyncStatus('idle');
      setLastSyncedAt(null);
      lastSyncedFpRef.current = '';
      remoteVersionRef.current = null;
      initialSyncDoneRef.current = false;
      setNotice('Sesión cerrada. Tus datos siguen guardados en este navegador.');
    } finally {
      setBusy(false);
    }
  }

  const localStats = workspaceStats(workspace);
  const remoteStats = conflictRemote ? workspaceStats(conflictRemote.workspace) : null;
  const shortName = session ? session.user.email.split('@')[0] : null;

  return (
    <>
      <button
        type="button"
        className={`button ghost compact cloud-btn ${syncStatus === 'conflict' || syncStatus === 'error' ? 'cloud-warn' : session ? 'cloud-on' : ''}`}
        onClick={() => { setOpen(true); setError(''); setNotice(''); }}
        title={
          session
            ? `Cuenta conectada (${session.user.email}) · ${syncStatus === 'synced' ? 'Sincronizado' : syncStatus === 'syncing' ? 'Guardando…' : syncStatus === 'conflict' ? 'Elige qué copia conservar' : 'Pulsa para sincronizar'}`
            : 'Inicia sesión o crea una cuenta para guardar tus builds entre navegadores'
        }
      >
        {syncStatus === 'error' ? <CloudOff size={14} /> : session ? <Cloud size={14} /> : <User size={14} />}
        <span>
          {session
            ? syncStatus === 'syncing'
              ? 'Guardando…'
              : syncStatus === 'conflict'
                ? 'Conflicto nube'
                : shortName
            : 'Cuenta'}
        </span>
      </button>

      {open && (
        <div className="cloud-backdrop" role="presentation" onClick={() => !busy && setOpen(false)}>
          <div
            className="cloud-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cloud-modal-title"
            onClick={e => e.stopPropagation()}
          >
            <header className="cloud-modal-head">
              <h2 id="cloud-modal-title">
                <Cloud size={16} aria-hidden="true" />
                {session ? 'Tu cuenta en la nube' : 'Guardar en la nube (opcional)'}
              </h2>
              <button type="button" className="icon-button" aria-label="Cerrar" onClick={() => setOpen(false)}>
                <X size={15} />
              </button>
            </header>

            {conflictRemote && remoteStats ? (
              <div className="cloud-body">
                <p className="cloud-note">
                  Tienes datos distintos en <strong>este navegador</strong> y en <strong>tu cuenta</strong>. Elige cuál copia quieres conservar (la otra se reemplazará):
                </p>
                <div className="cloud-compare">
                  <div className="cloud-box">
                    <strong>Este navegador</strong>
                    <small>{localStats.builds} build(s) · {localStats.equippedPieces} piezas · {localStats.characters} PJ · {localStats.jobs} oficios</small>
                    <button type="button" className="button secondary compact" disabled={busy} onClick={() => void resolveWithLocal()}>
                      Subir este navegador
                    </button>
                  </div>
                  <div className="cloud-box">
                    <strong>Tu cuenta en la nube</strong>
                    <small>{remoteStats.builds} build(s) · {remoteStats.equippedPieces} piezas · {remoteStats.characters} PJ · {remoteStats.jobs} oficios</small>
                    <button type="button" className="button primary compact" disabled={busy} onClick={() => void resolveWithCloud()}>
                      Cargar de la nube
                    </button>
                  </div>
                </div>
                {error && <p className="cloud-error" role="alert">{error}</p>}
              </div>
            ) : session ? (
              <div className="cloud-body">
                <p className="cloud-note">
                  Conectado como <strong>{session.user.email}</strong>.
                  {lastSyncedAt && (
                    <> Última sincronización: {new Date(lastSyncedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}.</>
                  )}
                </p>
                <p className="cloud-hint">
                  Tus builds, personajes, oficios e inventario se guardan solos al editar, para que puedas abrirlos en cualquier navegador o PC.
                </p>
                {error && <p className="cloud-error" role="alert">{error}</p>}
                {notice && <p className="cloud-ok" role="status">{notice}</p>}
                <div className="cloud-actions">
                  <button
                    type="button"
                    className="button primary compact"
                    disabled={busy || syncStatus === 'syncing'}
                    onClick={() => void syncWithCloud(session, false)}
                  >
                    <RefreshCw size={13} /> Sincronizar ahora
                  </button>
                  <button type="button" className="button ghost compact" disabled={busy} onClick={() => void handleSignOut()}>
                    <LogOut size={13} /> Cerrar sesión
                  </button>
                </div>
              </div>
            ) : (
              <form className="cloud-body" onSubmit={e => void handleSubmit(e)}>
                <div className="cloud-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => { setMode('login'); setError(''); setNotice(''); }}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'signup'}
                    onClick={() => { setMode('signup'); setError(''); setNotice(''); }}
                  >
                    Crear cuenta
                  </button>
                </div>
                <p className="cloud-hint">
                  Crea una cuenta sencilla para no perder tus builds y oficios si cambias de navegador o PC. No es obligatorio para usar Elioscope.
                </p>
                <label className="field">
                  <span>Correo electrónico</span>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                  />
                </label>
                <label className="field">
                  <span>Contraseña</span>
                  <input
                    type="password"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={mode === 'signup' ? 6 : 1}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Mínimo 6 caracteres' : 'Tu contraseña'}
                  />
                </label>
                {error && <p className="cloud-error" role="alert">{error}</p>}
                {notice && <p className="cloud-ok" role="status">{notice}</p>}
                <div className="cloud-actions">
                  <button type="submit" className="button primary compact" disabled={busy}>
                    {busy ? 'Conectando…' : mode === 'login' ? 'Entrar y sincronizar' : 'Crear cuenta gratis'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
