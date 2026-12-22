/** Setzt eine Titelzeile unter das Bild; das Bild selbst bleibt unverdeckt und ungekuerzt (#173). */
export function withTitleLine(src: HTMLCanvasElement, text: string): HTMLCanvasElement {
  const k = Math.max(1, src.width / 1400);
  const h = Math.round(34 * k);
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height + h;
  const ctx = out.getContext('2d');
  if (!ctx) return src;
  ctx.drawImage(src, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, src.height, out.width, h);
  ctx.fillStyle = '#1a2230';
  ctx.font = `${Math.round(14 * k)}px "Public Sans", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 14 * k, src.height + h / 2, out.width - 28 * k);
  return out;
}
