-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "baseline_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "baseline_end" DATE,
ADD COLUMN     "baseline_start" DATE;

-- CreateTable
CREATE TABLE "task_plan_changes" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER NOT NULL,
    "user_id" INTEGER,
    "old_start" DATE NOT NULL,
    "old_end" DATE NOT NULL,
    "new_start" DATE NOT NULL,
    "new_end" DATE NOT NULL,
    "reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_plan_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "task_plan_changes_task_id_created_at_idx" ON "task_plan_changes"("task_id", "created_at");

-- AddForeignKey
ALTER TABLE "task_plan_changes" ADD CONSTRAINT "task_plan_changes_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_plan_changes" ADD CONSTRAINT "task_plan_changes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
