-- AlterEnum
ALTER TYPE "LocalSuccessorStatus" ADD VALUE 'APPLIED';

-- AlterTable
ALTER TABLE "Local" ADD COLUMN "permissionGrantsEnforced" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "local_successor_plans" ADD COLUMN "appliedAt" TIMESTAMP(3),
ADD COLUMN "appliedByUserId" TEXT,
ADD COLUMN "previousOwnerMembershipId" TEXT;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_appliedByUserId_fkey" FOREIGN KEY ("appliedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_successor_plans" ADD CONSTRAINT "local_successor_plans_previousOwnerMembershipId_fkey" FOREIGN KEY ("previousOwnerMembershipId") REFERENCES "LocalMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;