-- CreateEnum
CREATE TYPE "LocalEmergencyHandoverStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "local_emergency_handovers" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "nomineeMembershipId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "LocalEmergencyHandoverStatus" NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestedByUserId" TEXT,
    "requestedByAdminId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedByAdminId" TEXT,
    "decisionNote" TEXT,
    "previousOwnerMembershipId" TEXT,
    "appliedAt" TIMESTAMP(3),

    CONSTRAINT "local_emergency_handovers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "local_emergency_handovers_localId_status_requestedAt_idx" ON "local_emergency_handovers"("localId", "status", "requestedAt");

-- AddForeignKey
ALTER TABLE "local_emergency_handovers" ADD CONSTRAINT "local_emergency_handovers_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_emergency_handovers" ADD CONSTRAINT "local_emergency_handovers_nomineeMembershipId_fkey" FOREIGN KEY ("nomineeMembershipId") REFERENCES "LocalMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_emergency_handovers" ADD CONSTRAINT "local_emergency_handovers_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_emergency_handovers" ADD CONSTRAINT "local_emergency_handovers_requestedByAdminId_fkey" FOREIGN KEY ("requestedByAdminId") REFERENCES "gathering_admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_emergency_handovers" ADD CONSTRAINT "local_emergency_handovers_decidedByAdminId_fkey" FOREIGN KEY ("decidedByAdminId") REFERENCES "gathering_admin_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_emergency_handovers" ADD CONSTRAINT "local_emergency_handovers_previousOwnerMembershipId_fkey" FOREIGN KEY ("previousOwnerMembershipId") REFERENCES "LocalMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;