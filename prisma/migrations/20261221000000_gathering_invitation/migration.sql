-- CreateEnum
CREATE TYPE "GatheringInvitationStatus" AS ENUM ('DRAFT', 'LINKED', 'PUBLISHED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "GatheringInvitation" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "eventId" TEXT,
    "authorUserId" TEXT NOT NULL,
    "giInvitationId" TEXT,
    "title" TEXT,
    "publicUrl" TEXT,
    "status" "GatheringInvitationStatus" NOT NULL DEFAULT 'DRAFT',
    "operatingYear" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GatheringInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GatheringInvitationLaunch" (
    "id" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "eventId" TEXT,
    "userId" TEXT NOT NULL,
    "invitationId" TEXT,
    "scope" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GatheringInvitationLaunch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GatheringInvitation_giInvitationId_key" ON "GatheringInvitation"("giInvitationId");

-- CreateIndex
CREATE INDEX "GatheringInvitation_groupId_createdAt_idx" ON "GatheringInvitation"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "GatheringInvitation_eventId_idx" ON "GatheringInvitation"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "GatheringInvitationLaunch_jti_key" ON "GatheringInvitationLaunch"("jti");

-- CreateIndex
CREATE INDEX "GatheringInvitationLaunch_groupId_createdAt_idx" ON "GatheringInvitationLaunch"("groupId", "createdAt");


-- AddForeignKey
ALTER TABLE "GatheringInvitation" ADD CONSTRAINT "GatheringInvitation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatheringInvitation" ADD CONSTRAINT "GatheringInvitation_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "gathering_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatheringInvitation" ADD CONSTRAINT "GatheringInvitation_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatheringInvitationLaunch" ADD CONSTRAINT "GatheringInvitationLaunch_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GatheringInvitationLaunch" ADD CONSTRAINT "GatheringInvitationLaunch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
