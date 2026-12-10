'use client';

import { ChevronRight, Lightbulb } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { tipIndex, usableTips, type Tip } from './tips-logic';

let tipsPromise: Promise<Tip[]> | null = null;

/** «Consejo del juego»: one of Wakfu's own tips, read from the player's install (desktop only). */
export function GameTip() {
  const [tips, setTips] = useState<Tip[]>([]);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge) return;
    let live = true;
    tipsPromise ??= bridge.core.invoke<unknown>('game_tips').then(usableTips).catch(() => []);
    void tipsPromise.then(list => { if (live) setTips(list); });
    return () => { live = false; };
  }, []);
  const index = tipIndex(tips.length, Math.floor(Date.now() / 86_400_000), step);
  if (index < 0) return null;
  return (
    <aside className="wk-game-tip" aria-live="polite">
      <p className="wk-quest-kind"><Lightbulb size={13} aria-hidden="true" /> Consejo del juego</p>
      {tips[index].paragraphs.map((paragraph, i) => (
        <p key={i}>{paragraph.map((segment, j) => segment.strong ? <b key={j}>{segment.text}</b> : <span key={j}>{segment.text}</span>)}</p>
      ))}
      <button type="button" className="wk-tip-next" onClick={() => setStep(step + 1)}>Otro consejo <ChevronRight size={13} /></button>
    </aside>
  );
}
