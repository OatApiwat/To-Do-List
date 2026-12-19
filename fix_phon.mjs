// Replace the PHON table block in build_film.mjs with a clean version
import fs from 'node:fs';
const lines = fs.readFileSync('build_film.mjs', 'utf8').split('\n');
const repl = [
  'const PHON = [',
  "  ['กกขคฆง', 'k'], ['จฉชซฐถฑธศษส', 's'], ['ทธท', 't'], ['พฟภ', 'p'], ['บป', 'b'],",
  "  ['นณญ', 'n'], ['ม', 'm'], ['ย', 'y'], ['ว', 'w'], ['รรลฬ', 'r'],",
  "  ['หฮ', 'h'], ['เแ', 'e'], ['ใไ', 'i'], ['ี', 'i'], ['ูู้', 'u'],",
  "  ['็', 'x'], ['์', 'x'],",
  '];',
];
const start = lines.findIndex((l) => l.startsWith('const PHON = ['));
if (start < 0) throw new Error('PHON block not found');
let end = start;
while (end < lines.length && lines[end].trim() !== '];') end++;
lines.splice(start, end - start + 1, ...repl);
fs.writeFileSync('build_film.mjs', lines.join('\n'));
console.log('PHON replaced (lines', start + 1 + '-' + (end + 1) + ')');
