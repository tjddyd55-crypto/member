-- CreateEnum
CREATE TYPE "LocalSuccessorStatus" AS ENUM ('NOMINATED', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "local_successor_plans" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "organization" "PositionOrganization" NOT NULL DEFAULT 'ACTIVE',
    "targetYear" INTEGER NOT NULL,
    "nomineeMemberProfileId" TEXT NOT NULL,
    "nomineeMembershipId" TEXT NOT NULL,
    "status" "LocalSuccessorStatus" NOT NULL,
    "nominatedByUserId" TEXT NOT NULL,
    "nominatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "respondedByUserId" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledByUserId" TEXT,
    "effectiveDate" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "local_successor_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "local_successor_plans_localId_organization_targetYear_status_idx" ON "local_successor_plans"("localId", "organization", "targetYear", "status");

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_nomineeMemberProfileId_fkey" FOREIGN KEY ("nomineeMemberProfileId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_nomineeMembershipId_fkey" FOREIGN KEY ("nomineeMembershipId") REFERENCES "LocalMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_nominatedByUserId_fkey" FOREIGN KEY ("nominatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_respondedByUserId_fkey" FOREIGN KEY ("respondedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_cancelledByUserId_fkey" FOREIGN KEY ("cancelledByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;