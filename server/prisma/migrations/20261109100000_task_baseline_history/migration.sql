-- Per-task baseline history.
-- Every "Set baseline" click on a task inserts a row here; the latest non-deleted row is
-- mirrored onto tasks.baseline_start / tasks.baseline_end so slip calc stays a single-column read.
CREATE TABLE "task_baselines" (
    "id"         SERIAL      NOT NULL,
    "task_id"    INTEGER     NOT NULL,
    "version"    INTEGER     NOT NULL,
    "plan_start" DATE        NOT NULL,
    "plan_end"   DATE        NOT NULL,
    "label"      VARCHAR(100),
    "note"       VARCHAR(500),
    "saved_by_id" INTEGER,
    "saved_at"   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "task_baselines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "task_baselines_task_id_fkey"  FOREIGN KEY ("task_id")     REFERENCES "tasks" ("id") ON DELETE CASCADE,
    CONSTRAINT "task_baselines_saved_by_id_fkey" FOREIGN KEY ("saved_by_id") REFERENCES "users" ("id") ON DELETE SET NULL,
    CONSTRAINT "task_baselines_task_id_version_key" UNIQUE ("task_id", "version")
);
CREATE INDEX "task_baselines_task_id_saved_at_idx" ON "task_baselines" ("task_id", "saved_at");

-- Backfill: every task that already has a snapshot on tasks.baseline_* gets a v1 row.
-- Version starts at 1 so the "Set new baseline" click continues from there.
INSERT INTO "task_baselines" ("task_id", "version", "plan_start", "plan_end", "label", "saved_at", "saved_by_id")
SELECT
    t."id",
    1,
    t."baseline_start",
    t."baseline_end",
    'Imported from project baseline',
    COALESCE(p."baseline_at", t."updated_at"),
    NULL
FROM "tasks" t
JOIN "projects" p ON p."id" = t."project_id"
WHERE t."baseline_start" IS NOT NULL AND t."baseline_end" IS NOT NULL;
