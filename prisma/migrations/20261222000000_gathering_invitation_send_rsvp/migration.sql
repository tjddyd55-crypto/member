-- CreateEnum
CREATE TYPE "GatheringInvitationRecipientKind" AS ENUM ('MEMBER', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "GatheringInvitationRsvpSource" AS ENUM ('recipient', 'public');

-- CreateEnum
CREATE TYPE "GatheringInvitationAttendance" AS ENUM ('yes', 'no', 'maybe');

-- CreateEnum
CREATE TYPE "GatheringInvitationSendChannel" AS ENUM ('LINK', 'SMS_MOCK');

-- CreateEnum
CREATE TYPE "GatheringInvitationSendLogStatus" AS ENUM ('RECORDED', 'MOCK_SENT');

-- CreateTable
CREATE TABLE "gathering_invitation_recipients" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "membershipId" TEXT,
    "externalName" TEXT,
    "kind" "GatheringInvitationRecipientKind" NOT NULL,
    "giRecipientId" TEXT,
    "tokenIssuedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gathering_invitation_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gathering_invitation_rsvps" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "eventId" TEXT,
    "giRsvpId" TEXT NOT NULL,
    "recipientId" TEXT,
    "source" "GatheringInvitationRsvpSource" NOT NULL,
    "attendance" "GatheringInvitationAttendance" NOT NULL,
    "guestCount" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gathering_invitation_rsvps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gathering_invitation_rsvp_events" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "giRsvpId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gathering_invitation_rsvp_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gathering_invitation_send_logs" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "channel" "GatheringInvitationSendChannel" NOT NULL,
    "recipientCount" INTEGER NOT NULL,
    "status" "GatheringInvitationSendLogStatus" NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gathering_invitation_send_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gathering_invitation_storage_reports" (
    "groupId" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "fileCount" INTEGER NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gathering_invitation_storage_reports_pkey" PRIMARY KEY ("groupId")
);

-- CreateIndex
CREATE UNIQUE INDEX "gathering_invitation_recipients_invitationId_membershipId_key" ON "gathering_invitation_recipients"("invitationId", "membershipId");

-- CreateIndex
CREATE INDEX "gathering_invitation_recipients_invitationId_createdAt_idx" ON "gathering_invitation_recipients"("invitationId", "createdAt");

-- CreateIndex
CREATE INDEX "gathering_invitation_recipients_groupId_idx" ON "gathering_invitation_recipients"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "gathering_invitation_rsvps_giRsvpId_key" ON "gathering_invitation_rsvps"("giRsvpId");

-- CreateIndex
CREATE INDEX "gathering_invitation_rsvps_invitationId_idx" ON "gathering_invitation_rsvps"("invitationId");

-- CreateIndex
CREATE INDEX "gathering_invitation_rsvps_groupId_eventId_idx" ON "gathering_invitation_rsvps"("groupId", "eventId");

-- CreateIndex
CREATE UNIQUE INDEX "gathering_invitation_rsvp_events_idempotencyKey_key" ON "gathering_invitation_rsvp_events"("idempotencyKey");

-- CreateIndex
CREATE INDEX "gathering_invitation_rsvp_events_giRsvpId_idx" ON "gathering_invitation_rsvp_events"("giRsvpId");

-- CreateIndex
CREATE INDEX "gathering_invitation_send_logs_invitationId_createdAt_idx" ON "gathering_invitation_send_logs"("invitationId", "createdAt");

-- AddForeignKey
ALTER TABLE "gathering_invitation_recipients" ADD CONSTRAINT "gathering_invitation_recipients_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "GatheringInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_recipients" ADD CONSTRAINT "gathering_invitation_recipients_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_recipients" ADD CONSTRAINT "gathering_invitation_recipients_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "gathering_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_recipients" ADD CONSTRAINT "gathering_invitation_recipients_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_rsvps" ADD CONSTRAINT "gathering_invitation_rsvps_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "GatheringInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_rsvps" ADD CONSTRAINT "gathering_invitation_rsvps_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_rsvps" ADD CONSTRAINT "gathering_invitation_rsvps_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "gathering_invitation_recipients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_send_logs" ADD CONSTRAINT "gathering_invitation_send_logs_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "GatheringInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_send_logs" ADD CONSTRAINT "gathering_invitation_send_logs_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_send_logs" ADD CONSTRAINT "gathering_invitation_send_logs_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_invitation_storage_reports" ADD CONSTRAINT "gathering_invitation_storage_reports_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;