// Frame-diff check on the rendered draft: find stretches with no pixel change (dead air)
import { execSync } from 'node:child_process';
const D = 'video/hyperframes-tutorial/film/renders/draft.mp4';
// ffmpeg signalstats or simple scene detection: use freezedetect
const out = execSync(
  `ffmpeg -hide_banner -i "${D}" -vf "freezedetect=n=-0.5dB:d=2.5" -map 0:v -f null - 2>&1`,
  { maxBuffer: 64 * 1024 * 1024, shell: 'cmd.exe' }
).toString();
for (const ln of out.split('\n')) {
  if (ln.includes('freeze_start') || ln.includes('freeze_end') || ln.includes('freeze_duration')) {
    const m = ln.match(/freeze_(start|end|duration): ([\d.]+)/);
    if (m) console.log(m[0]);
  }
}
