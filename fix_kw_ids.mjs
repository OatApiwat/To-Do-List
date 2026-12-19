// Give every .kw span a unique id (studio_missing_editable_id) and drop redundant data-k* attrs
import fs from 'node:fs';
const p = 'video/hyperframes-tutorial/film/compositions/captions.html';
let s = fs.readFileSync(p, 'utf8');
let n = 0;
s = s.replace(/<span class="kw clip"/g, () => `<span id="kw-${n++}" class="kw clip"`);
s = s.replace(/ data-kstart="[\d.]+" data-kend="[\d.]+"/g, '');
fs.writeFileSync(p, s);
console.log('kw ids:', n);
