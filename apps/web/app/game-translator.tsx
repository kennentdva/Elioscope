'use client';

import { Check, Copy, Languages, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTauriBridge } from './combat-native';

export interface GameTranslationRow {
  kind: string;
  es: string;
  en: string;
  fr: string;
  description?: string | null;
}

const KIND_FILTERS = ['Todos', 'Objeto', 'Hechizo', 'Estado', 'Monstruo', 'Misión', 'Zona'] as const;

/**
 * Offline ES / EN / FR game dictionary read directly from the player's installed
 * Wakfu `i18n_{es,en,fr}.jar` files (never bundled with Elioscope).
 */
export function GameTranslator() {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<(typeof KIND_FILTERS)[number]>('Todos');
  const [rows, setRows] = useState<GameTranslationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const desktop = Boolean(getTauriBridge());

  useEffect(() => {
    const trimmed = query.trim();
    if (!desktop || trimmed.length < 2) {
      setRows([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      const bridge = getTauriBridge();
      if (!bridge) return;
      void bridge.core
        .invoke<GameTranslationRow[]>('game_translate_search', { query: trimmed })
        .then(result => {
          if (alive) setRows(Array.isArray(result) ? result : []);
        })
        .catch(() => {
          if (alive) setRows([]);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 160);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [desktop, query]);

  const visible = kindFilter === 'Todos' ? rows : rows.filter(r => r.kind === kindFilter);

  function copyText(key: string, value: string) {
    if (!value) return;
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(cur => (cur === key ? null : cur)), 1400);
    });
  }

  return (
    <section className="quest-guide translator-guide" aria-label="Traductor local de Wakfu">
      <div className="quest-tools">
        <label className="quest-search">
          <span className="sr-only">Buscar término del juego en español, inglés o francés</span>
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Escribe un objeto, hechizo, estado, monstruo o zona en ES, EN o FR…"
            disabled={!desktop}
          />
        </label>
        <div className="quest-types" role="group" aria-label="Categoría">
          {KIND_FILTERS.map(kind => (
            <button
              key={kind}
              type="button"
              aria-pressed={kindFilter === kind}
              onClick={() => setKindFilter(kind)}
            >
              {kind}
            </button>
          ))}
        </div>
      </div>

      <p className="quest-summary">
        {!desktop ? (
          'El traductor local lee los textos de tu instalación de Wakfu en Elioscope para Windows.'
        ) : query.trim().length < 2 ? (
          <>
            <Languages size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} aria-hidden="true" />
            Escribe al menos 2 letras para cruzar al instante los archivos <code>i18n</code> de tu Wakfu instalado (ES · EN · FR).
          </>
        ) : loading ? (
          'Buscando en los textos de tu instalación…'
        ) : visible.length === 0 ? (
          `Sin coincidencias para «${query.trim()}».`
        ) : (
          `${visible.length} coincidencia${visible.length === 1 ? '' : 's'} leídas de tu Wakfu.`
        )}
      </p>

      <div className="translator-list">
        {visible.map((row, idx) => {
          const baseKey = `${row.kind}-${row.es}-${idx}`;
          return (
            <article key={baseKey} className="translator-card">
              <div className="translator-head">
                <span className="translator-kind">{row.kind}</span>
                <strong>{row.es}</strong>
                <button
                  type="button"
                  className="translator-copy"
                  title="Copiar nombre en español"
                  onClick={() => copyText(`${baseKey}-es`, row.es)}
                >
                  {copiedKey === `${baseKey}-es` ? <Check size={12} /> : <Copy size={12} />} ES
                </button>
              </div>
              <div className="translator-langs">
                {row.en && (
                  <button
                    type="button"
                    className="translator-lang"
                    title="Copiar nombre en inglés"
                    onClick={() => copyText(`${baseKey}-en`, row.en)}
                  >
                    <small>EN</small> <span>{row.en}</span>
                    {copiedKey === `${baseKey}-en` ? <Check size={11} /> : <Copy size={11} />}
                  </button>
                )}
                {row.fr && (
                  <button
                    type="button"
                    className="translator-lang"
                    title="Copiar nombre en francés"
                    onClick={() => copyText(`${baseKey}-fr`, row.fr)}
                  >
                    <small>FR</small> <span>{row.fr}</span>
                    {copiedKey === `${baseKey}-fr` ? <Check size={11} /> : <Copy size={11} />}
                  </button>
                )}
              </div>
              {row.description && <p className="translator-desc">{row.description}</p>}
            </article>
          );
        })}
        {desktop && query.trim().length < 2 && (
          <div className="translator-examples">
            <Search size={14} aria-hidden="true" />
            <span>Ejemplos rápidos:</span>
            {['Fulgurant', 'Sceau', 'Pulsar', 'Ogrest', 'Amakna'].map(sample => (
              <button key={sample} type="button" onClick={() => setQuery(sample)}>
                {sample}
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="quest-credit">
        Leído al vuelo desde los archivos de idioma instalados en tu equipo (100 % sin conexión, sin copiar ni distribuir textos de Ankama).
      </p>
    </section>
  );
}
