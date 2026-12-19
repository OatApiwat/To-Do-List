-- CreateEnum
CREATE TYPE "HolidayRepeat" AS ENUM ('NONE', 'WEEKLY', 'YEARLY');

-- AlterTable
ALTER TABLE "holidays" ADD COLUMN     "repeat" "HolidayRepeat" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "repeat_until" DATE;
