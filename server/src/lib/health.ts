// Project health shared by the project list: planned vs actual % (weighted by working days)
// and a RAG rating. Mirrors client/src/lib/projectHealth.ts used by the executive report.

/** NONE: nothing to rate (no open work yet, or the project is on hold, done or archived). */
export type Rag = 'GREEN' | 'AMBER' | 'RED' | 'NONE';

type LeafInput = { planStart: Date; planEnd: Date; progress: number; done: boolean; delayed: boolean; weight: number };

const DAY_MS = 86_400_000;

export function projectHealth(leaves: LeafInput[], today: Date, isActive: boolean) {
  const total = leaves.reduce((sum, leaf) => sum + leaf.weight, 0);
  let planned = 0;
  let actual = 0;
  for (const leaf of leaves) {
    const start = leaf.planStart.getTime();
    const end = leaf.planEnd.getTime();
    const now = today.getTime();
    const share = now < start ? 0 : now >= end ? 1 : (now - start + DAY_MS) / (end - start + DAY_MS);
    planned += leaf.weight * share * 100;
    actual += leaf.weight * leaf.progress;
  }
  const plannedProgress = total ? Math.round(planned / total) : 0;
  const actualProgress = total ? Math.round(actual / total) : 0;
  const variance = actualProgress - plannedProgress;
  const delayed = leaves.filter((leaf) => leaf.delayed).length;
  let health: Rag = isActive && leaves.length ? 'GREEN' : 'NONE';
  if (health === 'GREEN') {
    if (variance < -15 || delayed >= Math.max(3, Math.ceil(leaves.length * 0.15))) health = 'RED';
    else if (variance < -5 || delayed > 0) health = 'AMBER';
  }
  return { plannedProgress, actualProgress, health };
}
