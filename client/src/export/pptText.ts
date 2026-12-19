// PowerPoint only shrinks text to fit once someone edits it, so text set to "shrink" overflows its box
// when the file is opened. The exports pick font sizes up front instead, from rough Tahoma metrics.

/** Average glyph width in inches at `fontSize` points: Tahoma with some room to spare (wide fallback fonts, word wrap). */
const charW = (fontSize: number, bold: boolean) => (fontSize * (bold ? 0.66 : 0.58)) / 72;
/** Line height in inches. */
export const lineH = (fontSize: number) => (fontSize * 1.22) / 72;

/** Lines `text` wraps to in a box `w` inches wide (word wrap; long words break). */
export function wrapLines(text: string, w: number, fontSize: number, bold = false) {
  const perLine = Math.max(1, Math.floor(w / charW(fontSize, bold)));
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const len = word.length;
    if (used === 0) {
      lines += Math.floor((len - 1) / perLine);
      used = ((len - 1) % perLine) + 1;
    } else if (used + 1 + len <= perLine) {
      used += 1 + len;
    } else {
      lines += 1 + Math.floor((len - 1) / perLine);
      used = ((len - 1) % perLine) + 1;
    }
  }
  return lines;
}

export type TextPart = { text: string; bold?: boolean; scale?: number };

/** Height of parts stacked as paragraphs, the main size `fontSize` (each part may be scaled down). */
const blockH = (parts: TextPart[], w: number, fontSize: number) =>
  parts.reduce((sum, p) => {
    const size = fontSize * (p.scale ?? 1);
    return sum + wrapLines(p.text, w, size, p.bold) * lineH(size);
  }, 0);

/** Largest size from `max` down to `min` (half points) at which the parts fit in `w` × `h`; `min` when none does. */
export function fitFontSize(parts: TextPart[], w: number, h: number, max: number, min: number) {
  for (let size = max; size > min; size -= 0.5) if (blockH(parts, w, size) <= h) return size;
  return min;
}

/** `text` cut with … so it takes at most `maxLines` lines. */
export function clip(text: string, w: number, fontSize: number, maxLines: number, bold = false) {
  if (wrapLines(text, w, fontSize, bold) <= maxLines) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (wrapLines(`${text.slice(0, mid).trimEnd()}…`, w, fontSize, bold) <= maxLines) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

/** Rough width in inches of `text` on one line. */
export const textWidth = (text: string, fontSize: number, bold = false) => text.length * charW(fontSize, bold);
