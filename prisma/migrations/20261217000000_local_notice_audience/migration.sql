-- CreateEnum
CREATE TYPE "NoticeAudience" AS ENUM ('ALL', 'YB', 'OB');

-- AlterTable
ALTER TABLE "Notice" ADD COLUMN     "audience" "NoticeAudience" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "authorUserId" TEXT,
ADD COLUMN     "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Notice_localId_status_publishedAt_idx" ON "Notice"("localId", "status", "publishedAt");
