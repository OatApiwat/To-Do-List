// Adds the machine visits from the survey schedule under topic 5 of "IoT DX Project (SMEs SIM)",
// in the same shape as Bruker / Vision: one task per machine with Survey, Documents and Confirm SMEs.
// Safe to run again: machines and steps that already exist (same name) are skipped.
// Usage: node scripts/add-machines.mjs [http://localhost:4000]
import readline from 'node:readline';

const BASE = (process.argv[2] || 'http://localhost:4000').replace(/\/$/, '') + '/api';
const PROJECT = 'IoT DX Project (SMEs SIM)';
const TOPIC = 'Confirm Parameter and Installation Location at A2301';
const TEAM = { advantech: 'Advantech Team', apiwat: 'Apiwat N.', yip: 'YIP Team' };

// [visit date, PIC shown in the name, machine, pieces]
const VISITS = [
  ['2026-10-02', 'Pornchai', 'SAGA', 2],
  ['2026-10-02', 'Pornchai', 'Wave-C', 2],
  ['2026-10-05', 'Abhay', 'MDDP', 9],
  ['2026-10-07', 'Abhay', 'CHCP', 4],
  ['2026-10-07', 'Abhay', 'UVF', 1],
  ['2026-10-07', 'Abhay', 'UVL', 2],
  ['2026-10-07', 'Abhay', 'HA', 1],
  ['2026-10-07', 'Abhay', 'HAII', 1],
  ['2026-10-09', 'Abhay', 'AFT', 1],
  ['2026-10-09', 'Abhay', 'CALUL', 2],
  ['2026-10-12', 'Chartchai', 'APC', 3],
  ['2026-10-12', 'Chartchai', 'HA', 1],
  ['2026-10-12', 'Chartchai', 'PAC', 1],
  ['2026-10-14', 'Girish', 'ACL', 1],
  ['2026-10-14', 'Girish', 'AULD', 1],
  ['2026-10-14', 'Girish', 'DFP I', 1],
  ['2026-10-14', 'Girish', 'DFP II', 1],
  ['2026-10-14', 'Girish', 'JP3', 1],
  ['2026-10-14', 'Girish', 'LWM', 1],
  ['2026-10-14', 'Girish', 'TGM2', 1],
  ['2026-10-15', 'Girish', 'ADCP 3', 1],
  ['2026-10-15', 'Girish', 'FLBR', 1],
  ['2026-10-16', 'Chartchai', 'MPTS2', 1],
  ['2026-10-16', 'Chartchai', 'TGM2', 1],
  ['2026-10-19', 'Abhay', 'HMA', 4],
  ['2026-10-19', 'Abhay', 'LST', 1],
  ['2026-10-19', 'Abhay', 'DTC', 5, 'Survey moved from 06/10/2026 to 19/10/2026'],
  ['2026-10-20', 'Girish', 'Dry Cabinet', 1],
  ['2026-10-20', 'Girish', 'LBM I', 1],
  ['2026-10-20', 'Girish', 'LBM II', 1],
  ['2026-10-20', 'Girish', 'LIDM-LB', 1],
  ['2026-10-20', 'Girish', 'LSC', 1],
  ['2026-10-20', 'Girish', 'PLGR2', 1],
  ['2026-10-22', 'Abhay', 'APCM', 1],
  ['2026-10-22', 'Abhay', 'APD', 1],
  ['2026-10-22', 'Abhay / K.Sathip', 'DSSM', 4],
  ['2026-10-22', 'Abhay', 'CRST', 1],
  ['2026-10-22', 'Abhay / K.Wanchai', 'NDE', 1],
];
// Abhay's machines from 5-9 Oct are visited again on 21 Oct: one more survey step on each.
const SECOND_VISIT = { date: '2026-10-21', pic: 'Abhay', machines: ['MDDP', 'CHCP', 'UVF', 'UVL', 'HA', 'HAII', 'AFT', 'CALUL'] };

let token = '';
async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'Accept-Language': 'en', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data.error ?? ''}`);
  return data;
}

// One reader for the whole run, so typed (or piped) answers are never lost between questions.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = rl[Symbol.asyncIterator]();
let hiding = false;
rl._writeToOutput = (s) => rl.output.write(hiding ? s.replace(/[^\r\n]/g, '*') : s);
async function ask(question, hidden = false) {
  process.stdout.write(question);
  hiding = hidden;
  const { value = '' } = await lines.next();
  hiding = false;
  if (hidden) process.stdout.write('\n');
  return value.trim();
}

// Working days follow the app calendar: weekends off plus the holidays set up in the app.
let holidays = [];
const iso = (d) => d.toISOString().slice(0, 10);
const dmy = (s) => s.split('-').reverse().join('/');
function isWorkingDay(d) {
  const day = d.getUTCDay();
  if (day === 0 || day === 6) return false;
  return !holidays.some((h) => {
    if (h.repeatUntil && iso(d) > h.repeatUntil) return false;
    if (h.repeat === 'YEARLY') return h.date.slice(5) === iso(d).slice(5);
    if (h.repeat === 'WEEKLY') return new Date(h.date + 'T00:00:00Z').getUTCDay() === day;
    return h.date === iso(d);
  });
}
/** The next `count` working days after `from`: [first, last]. */
function nextWorkingDays(from, count) {
  const d = new Date(from + 'T00:00:00Z');
  const days = [];
  while (days.length < count) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isWorkingDay(d)) days.push(iso(d));
  }
  return [days[0], days[days.length - 1]];
}

function buildPlan(pic) {
  const people = (...keys) => keys.map((k) => pic[TEAM[k]]);
  return VISITS.map(([date, who, machine, pcs, remark]) => {
    const label = `${machine} ${pcs} PCs.`;
    const docs = nextWorkingDays(date, 2);
    const confirm = nextWorkingDays(docs[1], 3);
    const steps = [
      { name: `Survey Machine ${label}`, planStart: date, planEnd: date, assigneeIds: people('advantech', 'apiwat', 'yip') },
      { name: `Documents Machine ${label}`, planStart: docs[0], planEnd: docs[1], assigneeIds: people('advantech', 'yip') },
      { name: `Confirm SMEs Machine ${label}`, planStart: confirm[0], planEnd: confirm[1], assigneeIds: people('advantech', 'apiwat') },
    ];
    if (who === SECOND_VISIT.pic && SECOND_VISIT.machines.includes(machine) && date < SECOND_VISIT.date)
      steps.push({ name: `Survey Machine ${label} (2nd visit)`, planStart: SECOND_VISIT.date, planEnd: SECOND_VISIT.date, assigneeIds: people('advantech', 'apiwat', 'yip') });
    const end = steps.reduce((m, s) => (s.planEnd > m ? s.planEnd : m), date);
    return { name: `${label} (${who})`, planStart: date, planEnd: end, assigneeIds: people('advantech', 'apiwat', 'yip'), remark, steps };
  });
}

async function main() {
  console.log(`Server: ${BASE}`);
  const username = await ask('Username: ');
  const password = await ask('Password: ', true);
  token = (await api('POST', '/auth/login', { username, password })).token;

  const project = (await api('GET', '/projects')).find((p) => p.name === PROJECT);
  if (!project) throw new Error(`Project "${PROJECT}" not found.`);
  let tasks = await api('GET', `/projects/${project.id}/tasks`);
  const topic = tasks.find((t) => t.name === TOPIC && t.parentId === null);
  if (!topic) throw new Error(`Topic "${TOPIC}" not found in ${PROJECT}.`);

  const pic = Object.fromEntries((await api('GET', '/pics')).map((p) => [p.name, p.id]));
  for (const name of Object.values(TEAM)) if (!pic[name]) throw new Error(`PIC "${name}" not found.`);
  holidays = await api('GET', '/holidays');

  const plan = buildPlan(pic);
  const childOf = (parentId, name) => tasks.find((t) => t.parentId === parentId && t.name === name);
  const todo = plan.map((m) => {
    const existing = childOf(topic.id, m.name);
    const steps = existing ? m.steps.filter((s) => !childOf(existing.id, s.name)) : m.steps;
    return { ...m, existing, steps };
  });

  console.log(`\nTopic ${topic.wbs} ${topic.name}\n`);
  let count = 0;
  for (const m of todo) {
    if (m.existing && m.steps.length === 0) {
      console.log(`  = ${m.name} (already there)`);
      continue;
    }
    console.log(`  ${m.existing ? '=' : '+'} ${m.name}${m.remark ? `  [${m.remark}]` : ''}`);
    for (const s of m.steps) console.log(`      + ${s.name.padEnd(48)} ${dmy(s.planStart)} - ${dmy(s.planEnd)}`);
    count += (m.existing ? 0 : 1) + m.steps.length;
  }
  if (!count) return console.log('\nNothing to add.');
  if ((await ask(`\nAdd these ${count} tasks? Type Y to continue: `)).toUpperCase() !== 'Y') return console.log('Nothing was changed.');

  for (const m of todo) {
    if (!m.steps.length) continue;
    let parent = m.existing;
    if (!parent) {
      const { steps, existing, ...body } = m;
      tasks = await api('POST', `/projects/${project.id}/tasks`, { ...body, parentId: topic.id, remark: body.remark ?? null });
      parent = childOf(topic.id, m.name);
    }
    for (const s of m.steps) tasks = await api('POST', `/projects/${project.id}/tasks`, { ...s, parentId: parent.id });
    console.log(`  added ${m.name}`);
  }
  console.log('\nDone. Refresh the Gantt page to see them.');
}

main()
  .catch((err) => {
    console.error(`\nStopped: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
