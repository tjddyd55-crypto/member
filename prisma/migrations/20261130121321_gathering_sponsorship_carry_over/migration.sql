-- CreateEnum
CREATE TYPE "GatheringSponsorshipKind" AS ENUM ('CHANJO', 'HYEOPCHAN');

-- CreateEnum
CREATE TYPE "GatheringTransactionKind" AS ENUM ('GENERAL', 'CARRY_OVER');

-- AlterTable
ALTER TABLE "gathering_finance_transactions" ADD COLUMN "carryOverHandoverId" TEXT,
ADD COLUMN "carryOverSourceYear" INTEGER,
ADD COLUMN "counterpartyName" TEXT,
ADD COLUMN "kind" "GatheringTransactionKind" NOT NULL DEFAULT 'GENERAL',
ADD COLUMN "relatedMembershipId" TEXT;

-- AlterTable
ALTER TABLE "gathering_receipt_assets" ADD COLUMN "transactionId" TEXT;

-- CreateTable
CREATE TABLE "gathering_sponsorships" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "financeYearId" TEXT NOT NULL,
    "eventId" TEXT,
    "kind" "GatheringSponsorshipKind" NOT NULL,
    "providerMembershipId" TEXT,
    "providerUserId" TEXT,
    "providerName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "valueWon" INTEGER,
    "quantity" TEXT,
    "note" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedByUserId" TEXT,

    CONSTRAINT "gathering_sponsorships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gathering_sponsorship_attachments" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "sponsorshipId" TEXT NOT NULL,
    "financeYearId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "checksum" TEXT,
    "status" "GatheringObjectStatus" NOT NULL DEFAULT 'PENDING',
    "uploadedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "gathering_sponsorship_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "gathering_sponsorships_groupId_financeYearId_deletedAt_idx" ON "gathering_sponsorships"("groupId", "financeYearId", "deletedAt");

-- CreateIndex
CREATE INDEX "gathering_sponsorships_eventId_idx" ON "gathering_sponsorships"("eventId");

-- CreateIndex
CREATE INDEX "gathering_sponsorships_providerMembershipId_idx" ON "gathering_sponsorships"("providerMembershipId");

-- CreateIndex
CREATE UNIQUE INDEX "gathering_sponsorship_attachments_storageKey_key" ON "gathering_sponsorship_attachments"("storageKey");

-- CreateIndex
CREATE INDEX "gathering_sponsorship_attachments_sponsorshipId_idx" ON "gathering_sponsorship_attachments"("sponsorshipId");

-- CreateIndex
CREATE INDEX "gathering_sponsorship_attachments_groupId_financeYearId_idx" ON "gathering_sponsorship_attachments"("groupId", "financeYearId");

-- CreateIndex
CREATE INDEX "gathering_finance_transactions_relatedMembershipId_idx" ON "gathering_finance_transactions"("relatedMembershipId");

-- CreateIndex
CREATE INDEX "gathering_receipt_assets_transactionId_idx" ON "gathering_receipt_assets"("transactionId");

-- CreateIndex (거래 테이블에 deletedAt 없음 — kind=CARRY_OVER 연도당 1건)
CREATE UNIQUE INDEX "gathering_finance_transactions_carry_over_per_year_idx" ON "gathering_finance_transactions"("financeYearId") WHERE "kind" = 'CARRY_OVER';

-- AddForeignKey
ALTER TABLE "gathering_finance_transactions" ADD CONSTRAINT "gathering_finance_transactions_carryOverHandoverId_fkey" FOREIGN KEY ("carryOverHandoverId") REFERENCES "gathering_handovers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_finance_transactions" ADD CONSTRAINT "gathering_finance_transactions_relatedMembershipId_fkey" FOREIGN KEY ("relatedMembershipId") REFERENCES "gathering_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_financeYearId_fkey" FOREIGN KEY ("financeYearId") REFERENCES "gathering_finance_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "gathering_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_providerMembershipId_fkey" FOREIGN KEY ("providerMembershipId") REFERENCES "gathering_memberships"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_providerUserId_fkey" FOREIGN KEY ("providerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorships" ADD CONSTRAINT "gathering_sponsorships_deletedByUserId_fkey" FOREIGN KEY ("deletedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorship_attachments" ADD CONSTRAINT "gathering_sponsorship_attachments_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorship_attachments" ADD CONSTRAINT "gathering_sponsorship_attachments_sponsorshipId_fkey" FOREIGN KEY ("sponsorshipId") REFERENCES "gathering_sponsorships"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorship_attachments" ADD CONSTRAINT "gathering_sponsorship_attachments_financeYearId_fkey" FOREIGN KEY ("financeYearId") REFERENCES "gathering_finance_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_sponsorship_attachments" ADD CONSTRAINT "gathering_sponsorship_attachments_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gathering_receipt_assets" ADD CONSTRAINT "gathering_receipt_assets_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "gathering_finance_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;