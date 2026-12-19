// Marks the machine surveys under topic 5 of "IoT DX Project (SMEs SIM)" as done on their planned
// dates (Actual = Plan). Only surveys whose plan date has passed and that nobody has updated yet:
// any survey with progress or actual dates already entered is left exactly as it is.
// Usage: node scripts/survey-actuals.mjs [http://localhost:4000]
import readline from 'node:readline';

const BASE = (process.argv[2] || 'http://localhost:4000').replace(/\/$/, '') + '/api';
const PROJECT = 'IoT DX Project (SMEs SIM)';
const TOPIC = 'Confirm Parameter and Installation Location at A2301';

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

const dmy = (s) => s.split('-').reverse().join('/');
// Today in Thailand, like the app.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());

async function main() {
  console.log(`Server: ${BASE}`);
  const username = await ask('Username: ');
  const password = await ask('Password: ', true);
  token = (await api('POST', '/auth/login', { username, password })).token;

  const project = (await api('GET', '/projects')).find((p) => p.name === PROJECT);
  if (!project) throw new Error(`Project "${PROJECT}" not found.`);
  const tasks = await api('GET', `/projects/${project.id}/tasks`);
  const topic = tasks.find((t) => t.name === TOPIC && t.parentId === null);
  if (!topic) throw new Error(`Topic "${TOPIC}" not found in ${PROJECT}.`);

  const inTopic = tasks.filter((t) => t.wbs.startsWith(`${topic.wbs}.`));
  const surveys = inTopic.filter((t) => !t.hasChildren && t.name.startsWith('Survey Machine '));
  const untouched = (t) => t.status === 'NOT_STARTED' && t.progress === 0 && !t.actualStart && !t.actualEnd;
  const todo = surveys.filter((t) => untouched(t) && t.planEnd <= today);
  const kept = surveys.filter((t) => !untouched(t));
  const later = surveys.filter((t) => untouched(t) && t.planEnd > today);

  console.log(`\nTopic ${topic.wbs} ${topic.name}  (today ${dmy(today)})\n`);
  console.log(`Set Actual = Plan (done) on ${todo.length} survey(s):`);
  for (const t of todo) console.log(`  + ${t.wbs.padEnd(8)} ${t.name.padEnd(50)} ${dmy(t.planStart)} - ${dmy(t.planEnd)}`);
  console.log(`\nLeft as entered: ${kept.length} survey(s) already updated.`);
  console.log(`Not yet due: ${later.length} survey(s) planned after today.`);
  if (!todo.length) return console.log('\nNothing to change.');
  if ((await ask(`\nUpdate these ${todo.length} surveys? Type Y to continue: `)).toUpperCase() !== 'Y') return console.log('Nothing was changed.');

  for (const t of todo) {
    await api('PATCH', `/tasks/${t.id}`, { actualStart: t.planStart, actualEnd: t.planEnd });
    console.log(`  done ${t.wbs} ${t.name}`);
  }
  console.log('\nDone. Refresh the Gantt page to see them.');
}

main()
  .catch((err) => {
    console.error(`\nStopped: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
