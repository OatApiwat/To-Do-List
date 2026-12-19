// Give every audio clip its own Studio track (no overlaps) by rewriting index.html
import fs from 'node:fs';
const p = 'video/hyperframes-tutorial/film/index.html';
let s = fs.readFileSync(p, 'utf8');
let k = 0;
s = s.replace(/(<audio id="a-v\d\d"[^>]*data-track-index=")3(")/g, (m, a, b) => { k++; return a + (3 + k) + b; });
let j = 0;
s = s.replace(/(<audio id="a-sfx[^>]*data-track-index=")4(")/g, (m, a, b) => { j++; return a + (30 + (j % 2)) + b; });
fs.writeFileSync(p, s);
console.log('voice tracks:', k, 'sfx tracks:', j);
