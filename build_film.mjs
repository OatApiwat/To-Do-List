// Build the HyperFrames film project for the ToDoList tutorial.
// Scenes are screen-first: a near-full-frame <video> of the real app + a caption bar + a chip.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)));
const FILM = path.resolve(ROOT, 'video/hyperframes-tutorial/film');

// ---------- caption text (spoken script) ----------
const LINES = {
  v01: 'ทุกเช้า หัวหน้าโครงการต้องตอบให้ได้ แผนพร้อมส่งไหม ล่าช้าตรงไหน',
  v02: 'เข้าระบบด้วยบัญชีของตัวเอง แล้วแดชบอร์ดจะตอบก่อนเลย',
  v03: 'ภาพรวมทุกโปรเจกต์ สถานะ งานเกิน กำหนดส่ง ครบในหน้าจอเดียว',
  v04: 'กราฟ S-curve บอกความคืบหน้ารวมทั้งพอร์ต เทียบกับแผน',
  v05: 'หน้าโปรเจกต์ ดูแบบรายการ หรือบอร์ด CANBAN ก็ได้ แล้วเปิดเข้าไปในงาน',
  v06: 'ผังงาน GANTT แสดงแท่งแผนกับของจริง ซูมรายวัน รายสัปดาห์ หรือเดือน',
  v07: 'อยากเลื่อนแผน แค่ลากแท่ง แล้วย้อนกลับได้เสมอ',
  v08: 'คนทำงานกรอกเปอร์เซ็นต์ ระบบคิดวันจริงกับสถานะให้อัตโนมัติ',
  v09: 'มุม MILESTONE เห็นหมุดของแต่ละเฟส เรียงตามเวลา',
  v10: 'กดส่งออก เป็นไฟล์ EXCEL หรือ POWERPOINT พร้อมเสนอ',
  v11: 'งานซ้ำทุกวัน ทุกสัปดาห์ ใส่ไว้ในหน้างานประจำ จะเด้งเข้า DAILY TASK เอง',
  v12: 'สลับไทย อังกฤษ ได้ทุกหน้า ทุกคนใช้ระบบเดียวกัน',
  v13: 'สมชายกด เสร็จแล้ว ในนั้นเอง สายงานบน GANTT ก็ขยับทันที',
  v14: 'คำถามเดิม ตอบได้ในหน้าจอเดียว',
};

// scene model: [id, T_start, T_end, voiceId|'', mediaType, {src, mediaStart, rate}, cuts, chip, extra]
const S = [
  ['s-hook',     0.0,   9.2, 'v01', 'video', { src: 'assets/pass3.mp4', mediaStart: 58.4, rate: 1 }, [], '',
    { punch: 'ล่าช้า 31', sub: 'ทุกเช้า ต้องตอบให้ได้', first: 'Project Gantt · สอนใช้ทุกฟีเจอร์' }],
  ['s-login',    9.2,  16.6, 'v02', 'video', { src: 'assets/pass3.mp4', mediaStart: 1.4, rate: 1 }, [], 'เข้าสู่ระบบ'],
  ['s-dash',    16.6,  24.8, 'v03', 'video', { src: 'assets/pass3.mp4', mediaStart: 8.0, rate: 1.07 }, [], 'แดชบอร์ด'],
  ['s-scurve',  24.8,  32.4, 'v04', 'video', { src: 'assets/pass3.mp4', mediaStart: 15.6, rate: 1.14 }, [], 'ภาพรวมพอร์ต'],
  ['s-projects',32.4,  41.6, 'v05', 'video', { src: 'assets/pass3.mp4', mediaStart: 40.8, rate: 1 }, [{ t: 2.6, to: 6.0, ms: 45.6 }], 'โปรเจกต์'],
  ['s-gantt',   41.6,  50.8, 'v06', 'video', { src: 'assets/pass3.mp4', mediaStart: 57.6, rate: 1 }, [], 'ผังงาน Gantt'],
  ['s-drag',    50.8,  57.8, 'v07', 'video', { src: 'assets/pass3.mp4', mediaStart: 66.0, rate: 0.95 }, [], 'เลื่อนแผนด้วยการลาก'],
  ['s-progress',57.8,  66.8, 'v08', 'video', { src: 'assets/pass3.mp4', mediaStart: 74.2, rate: 1 }, [], 'ความคืบหน้า'],
  ['s-milestone',66.8, 73.3, 'v09', 'video', { src: 'assets/pass3.mp4', mediaStart: 83.0, rate: 1 }, [], 'Milestone'],
  ['s-export',  73.3,  82.0, 'v10', 'video', { src: 'assets/pass3.mp4', mediaStart: 89.2, rate: 1.15 }, [], 'ส่งออก'],
  ['s-routines',82.0,  91.8, 'v11', 'video', { src: 'assets/pass3.mp4', mediaStart: 104.6, rate: 1.15 }, [], 'งานประจำ'],
  ['s-lang',    91.8,  98.8, 'v12', 'video', { src: 'assets/pass3.mp4', mediaStart: 113.4, rate: 0.92 }, [], 'ไทย / English'],
  ['s-worker',  98.8, 109.0, 'v13', 'video', { src: 'assets/pass3.mp4', mediaStart: 126.0, rate: 1 }, [{ t: 5.6, to: 9.6, ms: 131.6 }], 'จากมือ ถึงกระดาน'],
  ['s-payoff', 109.0, 115.6, 'v14', 'video', { src: 'assets/pass3.mp4', mediaStart: 133.5, rate: 1 }, [], ''],
  ['s-end',    115.6, 122.6, '',    'image', { src: 'assets/freeze-payoff.png' }, [], '',
    { end: true }],
];

const fontFaces = `
      @font-face { font-family: 'Prompt'; src: url('assets/fonts/Prompt-Regular.ttf') format('truetype'); font-weight: 400; }
      @font-face { font-family: 'Prompt'; src: url('assets/fonts/Prompt-Medium.ttf') format('truetype'); font-weight: 500; }
      @font-face { font-family: 'Prompt'; src: url('assets/fonts/Prompt-SemiBold.ttf') format('truetype'); font-weight: 600; }
      @font-face { font-family: 'Prompt'; src: url('assets/fonts/Prompt-Bold.ttf') format('truetype'); font-weight: 700; }`;

fs.mkdirSync(path.join(FILM, 'compositions'), { recursive: true });

const sceneTls = [];
for (const [id, t0, t1, vid, mediaType, m, inner, chip, extra] of S) {
  const D = +(t1 - t0).toFixed(2);
  let innerHtml = '';
  if (mediaType === 'video') {
    const mediaStart = m.mediaStart.toFixed(2);
    const durGuess = 140;
    const localDur = +((durGuess - m.mediaStart) / m.rate).toFixed(2);
    const useDur = Math.min(D, localDur);
    const cuts = (inner || []).map((c) => {
      const firstLen = +(c.t).toFixed(2);
      const secondStart = +c.t.toFixed(2);
      const secondLen = +(c.to - c.t).toFixed(2);
      return `<video id="${id}-v2" class="clip" data-start="${secondStart}" data-duration="${secondLen}" data-track-index="1" data-track-kind="video" src="${m.src}" data-media-start="${c.ms}" data-playback-rate="1" muted playsinline style="position:absolute;left:0;top:0;width:1920px;height:1080px;object-fit:contain"></video>`;
    });
    const firstLen = inner && inner.length ? inner[0].t : D;
    innerHtml = `<video id="${id}-m0" class="clip" data-start="0" data-duration="${(+firstLen).toFixed(2)}" data-track-index="0" data-track-kind="video" src="${m.src}" data-media-start="${mediaStart}" data-playback-rate="${m.rate}" muted playsinline style="position:absolute;left:0;top:0;width:1920px;height:1080px;object-fit:contain"></video>${cuts.join('')}`;
  } else {
    innerHtml = `<img id="${id}-m0" class="clip" data-start="0" data-duration="${D}" data-track-index="0" src="${m.src}" style="position:absolute;left:0;top:0;width:1920px;height:1080px;object-fit:contain" />`;
  }

  const chipHtml = chip
    ? `<div id="${id}-chip" class="clip" data-start="0.2" data-duration="${(D - 0.4).toFixed(2)}" data-track-index="5"
        style="position:absolute;left:96px;top:100px;background:#4f46e5;color:#fff;font-weight:600;font-size:30px;line-height:1;padding:14px 26px;border-radius:999px;box-shadow:0 10px 28px rgba(15,23,42,.25)">${chip}</div>`
    : '';

  const punchHtml = extra && extra.punch
    ? `<div id="${id}-punch" data-track-index="6" style="position:absolute;right:150px;top:120px;text-align:right">
        <div id="${id}-punch-num" style="font-size:120px;font-weight:700;color:#e11d48;line-height:1;text-shadow:0 0 14px #fff,0 0 14px #fff,0 0 14px #fff">${extra.punch}</div>
        <div id="${id}-punch-sub" style="margin-top:14px;display:inline-block;font-size:40px;font-weight:600;color:#0f172a;background:rgba(248,250,252,.92);padding:10px 22px;border-radius:12px">${extra.sub}</div>
      </div>`
    : '';

  // optional early overlay that must exist at frame 0 (thumbnail)
  const firstHtml = extra && extra.first
    ? `<div id="${id}-first" class="clip" data-start="0" data-duration="${(D - 0.3).toFixed(2)}" data-track-index="7"
        style="position:absolute;left:96px;top:96px;background:#4f46e5;color:#fff;font-weight:600;font-size:34px;line-height:1;padding:16px 30px;border-radius:999px;box-shadow:0 10px 28px rgba(15,23,42,.3)">${extra.first}</div>`
    : '';

  const endHtml = extra && extra.end
    ? `<div id="${id}-end" data-track-index="6" style="position:absolute;inset:0;background:rgba(248,250,252,.86)">
        <div id="${id}-endrow" style="position:absolute;left:0;right:0;top:330px;display:flex;flex-direction:column;align-items:center;gap:26px">
          <img src="assets/logo.svg" style="width:96px;height:96px;border-radius:22px" />
          <div id="${id}-end-title" style="font-size:64px;font-weight:700;color:#0f172a">Project Gantt</div>
          <div id="${id}-end-line" style="font-size:34px;color:#334155">แผนงาน · ความคืบหน้า · รายงาน — จบในระบบเดียว</div>
        </div>
      </div>`
    : '';

  // per-scene GSAP
  let tlBody = '';
  tlBody += `tl.fromTo("#${id}-m0", { opacity: 0 }, { opacity: 1, duration: 0.01 }, 0);`;
  if (chip) {
    tlBody += `tl.fromTo("#${id}-chip", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.34, ease: "power3.out" }, 0.22);`;
    tlBody += `tl.to("#${id}-chip", { opacity: 0, duration: 0.25 }, ${(D - 0.6).toFixed(2)});`;
  }
  if (extra && extra.punch) {
    tlBody += `tl.fromTo("#${id}-punch-num", { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.42, ease: "back.out(2)" }, 0.5);`;
    tlBody += `tl.fromTo("#${id}-punch-sub", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, 1.1);`;
  }
  if (inner && inner.length) {
    tlBody += `tl.fromTo("#${id}-v2", { opacity: 0 }, { opacity: 1, duration: 0.01 }, ${inner[0].t});`;
  }
  if (extra && extra.end) {
    tlBody += `tl.fromTo("#${id}-end", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power2.out" }, 0.35);`;
    tlBody += `tl.fromTo("#${id}-endrow", { y: 26 }, { y: 0, duration: 0.6, ease: "power3.out" }, 0.5);`;
  }

  const file = `<template>
  <style>#root { position: absolute; inset: 0; font-family: 'Prompt', sans-serif; }${fontFaces}</style>
  <div id="root" data-composition-id="${id}" data-width="1920" data-height="1080">
    ${innerHtml}
    ${chipHtml}
    ${punchHtml}
    ${endHtml}
    ${firstHtml}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    ${tlBody}
    window.__timelines["${id}"] = tl;
  <\/script>
</template>
`;
  fs.writeFileSync(path.join(FILM, 'compositions', `${id}.html`), file, 'utf8');
}
console.log('scenes written:', S.map((s) => s[0]).join(', '));

// ---------- captions scene (karaoke) ----------
// align the SCRIPT text to ASR word timings with a monotonic DP (ASR Thai is
// phonetic, so use phonetic equivalence classes; latin words must match literally).
const norm = (c) => c.normalize('NFC');
const PHON = [
  ['กกขคฆง', 'k'], ['จฉชซฐถฑธศษส', 's'], ['ทธท', 't'], ['พฟภ', 'p'], ['บป', 'b'],
  ['นณญ', 'n'], ['ม', 'm'], ['ย', 'y'], ['ว', 'w'], ['รรลฬ', 'r'],
  ['หฮ', 'h'], ['เแ', 'e'], ['ใไ', 'i'], ['ี', 'i'], ['ูู้', 'u'],
  ['็', 'x'], ['์', 'x'],
];
function phon(ch) {
  for (const [chars, v] of PHON) if (chars.includes(ch)) return v;
  return ch;
}
function key(ch) { return /[A-Za-z0-9]/.test(ch) ? ch.toLowerCase() : phon(norm(ch)); }
function alignChunks(scriptText, asrWords) {
  const sw = asrWords.map((w) => w.w.replace(/\s+/g, '')).filter(Boolean);
  const sc = Array.from(norm(scriptText)).filter((c) => !/\s/.test(c));
  const S = sc.length, T = sw.length;
  if (!S || !T) return null;
  const sk = sc.map(key), tk = sw.map(key);
  const NEG = -1e9;
  let prev = new Float64Array(T + 1).fill(NEG); prev[0] = 0;
  const back = []; // back[i][j] = [i0, j0, matched]
  for (let i = 1; i <= S; i++) {
    const cur = new Float64Array(T + 1).fill(NEG);
    const bk = new Array(T + 1);
    for (let j = 1; j <= T; j++) {
      const m = sk[i - 1] === tk[j - 1] ? 1 : sk[i - 1] === tk[j - 1][0] ? 0.4 : -0.6;
      const dPrev = prev[j - 1], iCur = cur[j - 1], dDiag2 = prev[j];
      let best = dPrev + m, bk0 = [i - 1, j - 1];
      if (iCur + 0.05 > best) { best = iCur + 0.05; bk0 = [i, j - 1]; }
      if (dDiag2 - 0.1 > best) { best = dDiag2 - 0.1; bk0 = [i - 1, j]; }
      cur[j] = best; bk[j] = bk0;
    }
    back.push(bk); prev = cur;
  }
  // trace back
  const map = new Array(S).fill(null); // script char -> asr token index
  let i = S, j = T;
  while (i > 0 && j > 0) {
    const [pi, pj] = back[i - 1][j];
    if (pi === i - 1 && pj === j - 1) map[i - 1] = j - 1;
    i = pi; j = pj;
  }
  // build chunks: latin words whole, Thai grouped 3-6 chars, time = token span
  const words = asrWords.map((w) => w).filter((w) => w.w.trim());
  const chunks = [];
  let i2 = 0;
  const latinRun = /[A-Za-z0-9]/;
  while (i2 < S) {
    if (latinRun.test(sc[i2])) {
      let t = i2; while (t < S && latinRun.test(sc[t])) t++;
      const text = sc.slice(i2, t).join('');
      const idxs = map.slice(i2, t).filter((x) => x != null);
      const s0 = idxs.length ? words[idxs[0]].s : null;
      const e0 = idxs.length ? words[idxs[idxs.length - 1]].e : null;
      chunks.push({ text, s: s0, e: e0 });
      i2 = t;
    } else {
      let t = i2; while (t < S && !latinRun.test(sc[t])) t++;
      const thaiLen = t - i2;
      const want = Math.max(3, Math.min(6, Math.round(thaiLen / Math.max(1, Math.ceil(thaiLen / 5)))));
      while (i2 < t) {
        const end = Math.min(t, i2 + want);
        const idxs = map.slice(i2, end).filter((x) => x != null);
        const s0 = idxs.length ? words[idxs[0]].s : (chunks.length ? chunks[chunks.length - 1].e : 0);
        const e0 = idxs.length ? words[idxs[idxs.length - 1]].e : s0;
        chunks.push({ text: sc.slice(i2, end).join(''), s: s0, e: e0 });
        i2 = end;
      }
    }
  }
  // fill nulls forward/backward so every chunk has monotonic times
  for (let k = 1; k < chunks.length; k++) if (chunks[k].s == null) chunks[k].s = chunks[k - 1].e;
  for (let k = chunks.length - 2; k >= 0; k--) if (chunks[k].e == null) chunks[k].e = chunks[k + 1].s;
  return chunks;
}
function chunksFor(vid) {
  const tw = timings[vid];
  if (!tw || !tw.words || !tw.words.length) return null;
  return alignChunks(LINES[vid], tw.words.map((w) => ({ w: w.w, s: w.s, e: w.e })));
}
let capClips = '';
let capIdx = 0;
// karaoke: word timings from voice_timings.json (faster-whisper), aligned to script text
const timings = JSON.parse(fs.readFileSync(path.resolve('video/hyperframes-tutorial/voice_timings.json'), 'utf8'));
const LINES_A = [
  { id: 'v01', at: 1.3 }, { id: 'v02', at: 9.4 }, { id: 'v03', at: 16.9 }, { id: 'v04', at: 25.1 },
  { id: 'v05', at: 32.7 }, { id: 'v06', at: 41.9 }, { id: 'v07', at: 51.1 }, { id: 'v08', at: 58.1 },
  { id: 'v09', at: 67.1 }, { id: 'v10', at: 73.6 }, { id: 'v11', at: 82.3 }, { id: 'v12', at: 92.1 },
  { id: 'v13', at: 99.1 }, { id: 'v14', at: 110 },
];
const voiceStart = Object.fromEntries(LINES_A.map((l) => [l.id, l.at]));
const voiceDur = { v01: 7.04, v02: 6.037, v03: 6.827, v04: 6.293, v05: 7.872, v06: 7.893, v07: 4.715, v08: 7.019, v09: 5.12, v10: 5.419, v11: 7.68, v12: 4.971, v13: 6.016, v14: 2.987 };
const wordsCache = JSON.parse(fs.readFileSync(path.resolve('video/hyperframes-tutorial/caption_words.json'), 'utf8'));
for (let li = 0; li < LINES_A.length; li++) {
  const vid = LINES_A[li].id;
  const tw = timings[vid];
  if (!tw || !tw.words || !tw.words.length) continue;
  const kw = wordsCache[vid]; // [{w, s, e}] — script words with aligned times
  if (!kw || !kw.length) continue;
  const t0 = voiceStart[vid];
  const base = tw.words[0].s; // ASR clock offset
  const scale = voiceDur[vid] / (tw.words[tw.words.length - 1].e - base);
  // pack words into display rows of <= ~18 chars (<=3 rows)
  const rows = [];
  let row = [];
  let rowChars = 0;
  for (const c of kw) {
    if (row.length && rowChars + c.w.length > 18) { rows.push(row); row = []; rowChars = 0; }
    row.push(c); rowChars += c.w.length + 1;
  }
  if (row.length) rows.push(row);
  while (rows.length > 3) {
    let bi = 0, bs = Infinity;
    for (let k = 0; k < rows.length - 1; k++) {
      const sz = rows[k].length + rows[k + 1].length;
      if (sz < bs) { bs = sz; bi = k; }
    }
    rows.splice(bi, 2, rows[bi].concat(rows[bi + 1]));
  }
  const starts = rows.map((r) => t0 + (r[0].s - base) * scale + 0.1);
  for (let k = 1; k < starts.length; k++) starts[k] = Math.max(starts[k], starts[k - 1] + 0.6); // rows strictly sequential
  const lineEnd = t0 + voiceDur[vid];
  const nextStart = li + 1 < LINES_A.length ? LINES_A[li + 1].at : null;
  const hardEnd = nextStart ? nextStart - 0.15 : lineEnd + 0.9;
  rows.forEach((r, k) => {
    const winStart = Math.min(starts[k], hardEnd - 0.6);
    let winEnd = k === rows.length - 1 ? Math.min(lineEnd + 0.9, hardEnd) : Math.max(starts[k + 1], winStart + 0.6);
    winEnd = Math.min(winEnd, hardEnd);
    const d = Math.max(0.6, +(winEnd - winStart).toFixed(2)) - 0.015;
    const spans = r.map((c) => {
      const cs = Math.max(0, Math.min(d, (c.s - base) * scale + 0.1 - (winStart - t0)));
      return '<span class="kw" style="visibility:inherit" data-at="' + cs.toFixed(2) + '">' + c.w + '</span>';
    }).join(' ');
    capClips += '    <div id="cap-' + vid + '-' + k + '" class="clip" data-start="' + winStart.toFixed(2) + '" data-duration="' + d + '" data-track-index="0"\n' +
      '      style="position:absolute;left:160px;right:160px;bottom:64px;text-align:center">\n' +
      '      <span style="display:inline-block;background:rgba(15,23,42,.85);color:#fff;font-size:40px;font-weight:500;line-height:1.4;padding:12px 34px;border-radius:14px">' + spans + '</span>\n' +
      '    </div>\n';
    capIdx++;
  });
}
const capFile = `<template>
  <style>
    #root { position: absolute; inset: 0; font-family: 'Prompt', sans-serif; }${fontFaces}
    .kw { color: #cbd5e1; }
  </style>
  <div id="root" data-composition-id="caps" data-width="1920" data-height="1080">
    <div data-track-kind="captions" style="position:absolute;inset:0">
${capClips}    </div>
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    // karaoke highlight: word lights when its (root-clock) time arrives
    document.querySelectorAll('[id^="cap-"]').forEach((row) => {
      const offset = parseFloat(row.dataset.start);
      row.querySelectorAll('.kw').forEach((el) => {
        const at = parseFloat(el.dataset.at) - offset;
        if (at >= 0) tl.set(el, { color: '#A5B4FC' }, offset + at);
      });
    });
    window.__timelines["caps"] = tl;
  <\/script>
</template>
`;
fs.writeFileSync(path.join(FILM, 'compositions', 'captions.html'), capFile, 'utf8');
console.log('captions written');
