import type { BuildImagePiece } from './build-image-logic';
import { shareCanvas, truncate } from './recap-image';

// Rarity colours, as `--q0`…`--q7` in globals.css.
const QUALITY = ['#a4a8b0', '#e9e9ea', '#3ee59d', '#f08c26', '#e5e339', '#b07cff', '#3cb4f6', '#ff6cc6'];
const SLOT = { 1: 'Arma', 2: '2.ª mano', 3: 'Anillo', 4: 'Anillo', 5: 'Botas', 6: 'Amuleto', 7: 'Capa', 8: 'Cinturón', 9: 'Casco', 10: 'Coraza', 11: 'Hombreras', 12: 'Emblema', 13: 'Mascota', 14: 'Montura', 15: 'Traje' } as Record<number, string>;

export type BuildImage = {
  title: string;
  /** «Iop · Nivel 200 · Daño melé». */
  subtitle: string;
  stats: [string, string][];
  pieces: BuildImagePiece[];
};

/**
 * Draws a build to share (Discord, a forum): name, class and level, main numbers and pieces by
 * rarity. Text only, drawn on this PC: the item pictures come from Ankama's CDN and would taint
 * the canvas, and nothing is uploaded.
 */
export async function shareBuildImage(build: BuildImage): Promise<'copied' | 'downloaded'> {
  const W = 720;
  const rowH = 26;
  const statRows = Math.ceil(build.stats.length / 4);
  const H = 110 + statRows * 44 + build.pieces.length * rowH + 50;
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

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(truncate(ctx, build.title || 'Build', W - 40), 20, 44);
  ctx.fillStyle = '#43d1c1';
  ctx.font = '600 14px "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText(truncate(ctx, build.subtitle, W - 40), 20, 68);

  let y = 96;
  const colW = (W - 40) / 4;
  build.stats.forEach(([label, value], index) => {
    const x = 20 + (index % 4) * colW;
    const top = y + Math.floor(index / 4) * 44;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, top, colW - 8, 38);
    ctx.fillStyle = '#8fa3ab';
    ctx.font = '500 11px "IBM Plex Sans", "Segoe UI", sans-serif';
    ctx.fillText(truncate(ctx, label, colW - 20), x + 8, top + 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px "IBM Plex Mono", Consolas, monospace';
    ctx.fillText(value, x + 8, top + 31);
  });
  y += statRows * 44 + 10;

  for (const piece of build.pieces) {
    const color = QUALITY[piece.quality ?? 0] ?? QUALITY[0];
    ctx.fillStyle = color;
    ctx.fillRect(20, y + 4, 4, rowH - 8);
    ctx.fillStyle = '#8fa3ab';
    ctx.font = '500 12px "IBM Plex Sans", "Segoe UI", sans-serif';
    ctx.fillText(SLOT[piece.slot] ?? '', 32, y + 17);
    ctx.fillStyle = color;
    ctx.font = '700 14px "IBM Plex Sans", "Segoe UI", sans-serif';
    const name = `${piece.name}${piece.level ? `  ·  ${piece.level}` : ''}`;
    ctx.fillText(truncate(ctx, name, 400), 120, y + 17);
    if (piece.sublimation) {
      ctx.fillStyle = '#f1d88f';
      ctx.font = '600 12px "IBM Plex Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(truncate(ctx, piece.sublimation, 170), W - 20, y + 17);
      ctx.textAlign = 'left';
    }
    y += rowH;
  }

  ctx.fillStyle = '#6f8790';
  ctx.font = '500 11px "IBM Plex Sans", "Segoe UI", sans-serif';
  ctx.fillText('Hecho con Elioscope', 20, H - 18);
  return shareCanvas(canvas, `elioscope-build-${(build.title || 'build').replace(/[^\p{L}\d-]+/gu, '-').slice(0, 40)}.png`);
}
