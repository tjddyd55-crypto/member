-- CreateEnum
CREATE TYPE "LocalSmsTargetType" AS ENUM ('ALL', 'YB', 'OB', 'SELECTED');

-- CreateEnum
CREATE TYPE "LocalSmsBatchStatus" AS ENUM ('MOCK_RECORDED', 'DISABLED');

-- CreateEnum
CREATE TYPE "LocalSmsRecipientStatus" AS ENUM ('MOCK_SENT', 'SKIPPED_NO_CONSENT', 'SKIPPED_NO_PHONE');

-- CreateTable
CREATE TABLE "LocalSmsConsent" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "memberProfileId" TEXT NOT NULL,
    "consented" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "LocalSmsConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalSmsBatch" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "targetType" "LocalSmsTargetType" NOT NULL,
    "status" "LocalSmsBatchStatus" NOT NULL,
    "recipientCount" INTEGER NOT NULL,
    "excludedNoConsentCount" INTEGER NOT NULL,
    "excludedNoPhoneCount" INTEGER NOT NULL,
    "estimatedCostKrw" INTEGER,
    "scheduledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalSmsBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalSmsRecipient" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "memberProfileId" TEXT NOT NULL,
    "status" "LocalSmsRecipientStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocalSmsRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LocalSmsConsent_localId_memberProfileId_key" ON "LocalSmsConsent"("localId", "memberProfileId");

-- CreateIndex
CREATE INDEX "LocalSmsConsent_localId_idx" ON "LocalSmsConsent"("localId");

-- CreateIndex
CREATE INDEX "LocalSmsBatch_localId_createdAt_idx" ON "LocalSmsBatch"("localId", "createdAt");

-- CreateIndex
CREATE INDEX "LocalSmsRecipient_batchId_idx" ON "LocalSmsRecipient"("batchId");

-- AddForeignKey
ALTER TABLE "LocalSmsConsent" ADD CONSTRAINT "LocalSmsConsent_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalSmsConsent" ADD CONSTRAINT "LocalSmsConsent_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalSmsConsent" ADD CONSTRAINT "LocalSmsConsent_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalSmsBatch" ADD CONSTRAINT "LocalSmsBatch_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalSmsBatch" ADD CONSTRAINT "LocalSmsBatch_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalSmsRecipient" ADD CONSTRAINT "LocalSmsRecipient_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "LocalSmsBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalSmsRecipient" ADD CONSTRAINT "LocalSmsRecipient_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;