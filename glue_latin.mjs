// Build script-word captions from caption_words.json (pythainlp + DP alignment).
// Latin runs (CANBAN, S-curve, DAILY TASK...) are glued back into single display words.
import fs from 'node:fs';
const src = 'video/hyperframes-tutorial/caption_words.json';
const j = JSON.parse(fs.readFileSync(src, 'utf8'));
const latin = /[A-Za-z0-9]/;
for (const vid of Object.keys(j)) {
  const words = j[vid];
  // merge adjacent latin-only words into one chunk
  const out = [];
  for (const w of words) {
    const last = out[out.length - 1];
    if (latin.test(w.w) && last && latin.test(last.w)) {
      last.w += (/-|_/.test(w.w) ? '' : ' ') + w.w;
      last.e = w.e;
    } else out.push({ ...w });
  }
  j[vid] = out;
}
fs.writeFileSync(src.replace(/\.json$/, '.json'), JSON.stringify(j, null, 1), 'utf8');
for (const v of Object.keys(j)) console.log(v, j[v].length, 'words');
