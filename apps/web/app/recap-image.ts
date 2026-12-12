import type { NativeFight } from './combat-native';

const EL_COLORS: Record<string, string> = {
  fire: '#ff6438', water: '#2fb8ff', earth: '#65d654', air: '#b97aff',
  light: '#ffd84d', stasis: '#e35ee8', neutral: '#a6bac4',
};

const nf = new Intl.NumberFormat('es-CO');

/**
 * Draws a shareable summary of a fight (enemies, totals, allies' damage bars)
 * and copies it to the clipboard as PNG, or downloads it if copying fails.
 * Everything is drawn locally; nothing is uploaded.
 */
export async function shareRecapImage(fight: NativeFight): Promise<'copied' | 'downloaded'> {
  const allies = fight.fighters.filter(f => f.isAlly && f.damage > 0).sort((a, b) => b.damage - a.damage).slice(0, 8);
  const W = 640;
  const rowH = 34;
  const H = 150 + allies.length * rowH + 40;
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo crear la imagen.');
  ctx.scale(scale, scale);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0d1418');
  bg.addColorStop(1, '#141d22');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(67, 209, 193, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  const enemies = fight.enemies.length
    ? fight.enemies.map(e => (e.count > 1 ? `${e.count}× ${e.name}` : e.name)).join(', ')
    : fight.foes.join(', ') || 'Combate';
  ctx.fillStyle = '#43d1c1';
  ctx.font = '600 12px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText('ELIOSCOPE · RECAP DE COMBATE', 20, 28);
  ctx.fillStyle = '#e6eef2';
  ctx.font = '700 18px "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(truncate(ctx, enemies, W - 40), 20, 54);

  const mins = Math.floor((fight.durationSec || 0) / 60);
  const secs = (fight.durationSec || 0) % 60;
  const stats = [
    `${fight.victory ? 'Victoria' : 'Combate'} · ${mins}:${String(secs).padStart(2, '0')}`,
    `Daño ${nf.format(fight.totalDamage)}`,
    fight.totalHealing > 0 ? `Curas ${nf.format(fight.totalHealing)}` : '',
    (fight.totalXp ?? 0) > 0 ? `+${nf.format(fight.totalXp ?? 0)} XP` : '',
  ].filter(Boolean).join('   ');
  ctx.fillStyle = '#a9bcc3';
  ctx.font = '600 13px "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(stats, 20, 80);

  // Element split of the allies' damage.
  const elSum = fight.elements.reduce((s, e) => s + e.amount, 0);
  let x = 20;
  if (elSum > 0) {
    for (const e of fight.elements) {
      const w = ((W - 40) * e.amount) / elSum;
      ctx.fillStyle = EL_COLORS[e.element] ?? '#43d1c1';
      ctx.fillRect(x, 96, w, 5);
      x += w;
    }
  }

  const max = Math.max(1, ...allies.map(a => a.damage));
  allies.forEach((a, i) => {
    const y = 120 + i * rowH;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(20, y, W - 40, rowH - 8);
    ctx.fillStyle = i === 0 ? 'rgba(67, 209, 193, 0.55)' : 'rgba(67, 209, 193, 0.3)';
    ctx.fillRect(20, y, ((W - 40) * a.damage) / max, rowH - 8);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 13px "IBM Plex Sans", "Segoe UI", sans-serif';
    ctx.fillText(truncate(ctx, a.name, 300), 30, y + 17);
    const pct = fight.totalDamage > 0 ? Math.round((a.damage / fight.totalDamage) * 100) : 0;
    const right = `${nf.format(a.damage)}  ${pct}%`;
    ctx.font = '700 13px "IBM Plex Mono", Consolas, monospace';
    ctx.fillText(right, W - 30 - ctx.measureText(right).width, y + 17);
  });

  ctx.fillStyle = '#6f8790';
  ctx.font = '500 11px "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(new Date(fight.startedAt).toLocaleString('es-CO'), 20, H - 16);

  return shareCanvas(canvas, `elioscope-recap-${fight.id}.png`);
}

/** Copies a drawn image to the clipboard as PNG, or downloads it when the browser refuses. */
export async function shareCanvas(canvas: HTMLCanvasElement, fileName: string): Promise<'copied' | 'downloaded'> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('No se pudo crear la imagen.');
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return 'copied';
  } catch {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return 'downloaded';
  }
}

export function truncate(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > width) out = out.slice(0, -1);
  return out + '…';
}
