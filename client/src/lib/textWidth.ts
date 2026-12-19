let ctx: CanvasRenderingContext2D | null = null;
let family = '';

/** Rendered width in px of `text` in the app's font (canvas measurement, no layout). */
export function textWidth(text: string, size = 14, weight = 400): number {
  if (!ctx) {
    ctx = document.createElement('canvas').getContext('2d');
    family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  }
  if (!ctx) return text.length * size * 0.6;
  ctx.font = `${weight} ${size}px ${family}`;
  return ctx.measureText(text).width;
}
