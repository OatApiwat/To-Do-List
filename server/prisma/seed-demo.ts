// Demo data: departments, PICs linked to users, and one project with 500+ tasks.
// Run with `npm run db:seed-demo`. It is safe to re-run; it replaces the previous demo project.
import { PrismaClient, type TaskStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { loadCalendar, syncAncestors } from '../src/services/taskService.js';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const DEMO_PROJECT = 'Demo: Factory Expansion (500+ tasks)';

function utcToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

async function main() {
  const admin = await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } });

  const departmentNames = ['Engineering', 'Production', 'Quality', 'Procurement', 'IT'];
  const departments = [];
  for (const name of departmentNames) {
    departments.push(await prisma.department.upsert({ where: { name }, update: {}, create: { name } }));
  }

  const people = [
    { username: 'somchai', name: 'Somchai P.', depts: [0, 1] },
    { username: 'suda', name: 'Suda K.', depts: [2] },
    { username: 'anan', name: 'Anan T.', depts: [3] },
    { username: 'malee', name: 'Malee W.', depts: [4, 0] },
    { username: 'pm1', name: 'Project Manager', depts: [1], role: 'PM' as const },
  ];
  const pics = [];
  for (const p of people) {
    const user = await prisma.user.upsert({
      where: { username: p.username },
      update: {},
      create: { username: p.username, displayName: p.name, role: p.role ?? 'USER', passwordHash: await bcrypt.hash('password', 10) },
    });
    const existing = await prisma.pic.findUnique({ where: { userId: user.id } });
    pics.push(
      existing ??
        (await prisma.pic.create({
          data: {
            name: p.name,
            userId: user.id,
            departments: { create: p.depts.map((i) => ({ departmentId: departments[i].id })) },
          },
        })),
    );
  }

  // A read-only executive account (no PIC) for trying the Executive role.
  await prisma.user.upsert({
    where: { username: 'exec1' },
    update: {},
    create: { username: 'exec1', displayName: 'Executive', role: 'EXECUTIVE', passwordHash: await bcrypt.hash('password', 10) },
  });

  await prisma.project.deleteMany({ where: { name: DEMO_PROJECT } });
  const project = await prisma.project.create({
    data: {
      name: DEMO_PROJECT,
      description: 'Generated test project for checking Gantt performance with many tasks.',
      ownerId: admin.id,
      assignees: { create: pics.map((p) => ({ picId: p.id })) },
    },
  });

  // 12 phases x 6 work packages x 7 tasks = 504 leaf tasks (+ 84 parent tasks).
  const today = utcToday();
  const calendar = await loadCalendar(project);
  const projectStart = addDays(today, -60);
  let count = 0;
  for (let phase = 0; phase < 12; phase++) {
    const phaseTask = await prisma.task.create({
      data: { projectId: project.id, sortOrder: phase + 1, name: `Phase ${phase + 1}`, planStart: projectStart, planEnd: projectStart },
    });
    for (let wp = 0; wp < 6; wp++) {
      const wpTask = await prisma.task.create({
        data: { projectId: project.id, parentId: phaseTask.id, sortOrder: wp + 1, name: `Work package ${phase + 1}.${wp + 1}`, planStart: projectStart, planEnd: projectStart },
      });
      const leaves = [];
      for (let k = 0; k < 7; k++) {
        const start = addDays(projectStart, phase * 12 + wp * 3 + k * 2);
        const end = addDays(start, 2 + ((phase + wp + k) % 5));
        let status: TaskStatus = 'NOT_STARTED';
        let progress = 0;
        let actualStart: Date | null = null;
        let actualEnd: Date | null = null;
        if (end < today) {
          // Most past work is done; some is left behind to show delays.
          const late = (phase + k) % 6 === 0;
          status = late ? 'IN_PROGRESS' : 'DONE';
          progress = late ? 40 + k * 5 : 100;
          actualStart = addDays(start, k % 2);
          actualEnd = late ? null : addDays(end, (k % 3) - 1);
        } else if (start <= today) {
          status = 'IN_PROGRESS';
          progress = 20 + k * 10;
          actualStart = start;
        }
        leaves.push({
          projectId: project.id,
          parentId: wpTask.id,
          sortOrder: k + 1,
          name: `Task ${phase + 1}.${wp + 1}.${k + 1}`,
          planStart: start,
          planEnd: end,
          status,
          progress,
          actualStart,
          actualEnd,
          completedAt: status === 'DONE' ? new Date() : null,
        });
        count++;
      }
      for (const [k, leaf] of leaves.entries()) {
        await prisma.task.create({ data: { ...leaf, assignees: { create: [{ picId: pics[(phase + wp + k) % 4].id }] } } });
      }
      // Roll the new leaves up into the work package and phase.
      await syncAncestors(prisma, wpTask.id, calendar);
    }
  }
  console.log(`Created "${DEMO_PROJECT}" with ${count} leaf tasks.`);
  console.log('Demo users (password "password"):', people.map((p) => p.username).join(', '));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
