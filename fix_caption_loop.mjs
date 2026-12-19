// Replace the caption loop block in build_film.mjs with caption_loop_part.txt
import fs from 'node:fs';
const lines = fs.readFileSync('build_film.mjs', 'utf8').split('\n');
const start = lines.findIndex((l) => l.startsWith('const wordsCache') || l.startsWith('for (let li = 0; li < LINES_A.length; li++) {'));
if (start < 0) throw new Error('loop start not found');
let depth = 0, end = -1;
for (let i = start; i < lines.length; i++) {
  depth += (lines[i].match(/\{/g) || []).length - (lines[i].match(/\}/g) || []).length;
  if (i > start && depth <= 0) { end = i; break; }
}
console.log('replacing lines', start + 1, '-', end + 1);
const repl = fs.readFileSync('caption_loop_part.txt', 'utf8').replace(/\s+$/, '').split('\n');
lines.splice(start, end - start + 1, ...repl);
fs.writeFileSync('build_film.mjs', lines.join('\n'));
console.log('ok');
