-- CreateEnum
CREATE TYPE "RosterConfirmRequires" AS ENUM ('PRESIDENT', 'SECRETARY_GENERAL');

-- CreateEnum
CREATE TYPE "LocalRosterConfirmationStatus" AS ENUM ('CONFIRMED', 'REVOKED');

-- AlterTable
ALTER TABLE "Local" ADD COLUMN "rosterConfirmRequires" "RosterConfirmRequires" NOT NULL DEFAULT 'PRESIDENT';

-- CreateTable
CREATE TABLE "local_roster_confirmations" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "organization" "PositionOrganization" NOT NULL DEFAULT 'ACTIVE',
    "year" INTEGER NOT NULL,
    "status" "LocalRosterConfirmationStatus" NOT NULL,
    "confirmedAt" TIMESTAMP(3) NOT NULL,
    "confirmedByUserId" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "note" TEXT,

    CONSTRAINT "local_roster_confirmations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "local_roster_confirmations_localId_organization_year_key" ON "local_roster_confirmations"("localId", "organization", "year");

-- CreateIndex
CREATE INDEX "local_roster_confirmations_localId_year_idx" ON "local_roster_confirmations"("localId", "year");

-- AddForeignKey
ALTER TABLE "local_roster_confirmations" ADD CONSTRAINT "local_roster_confirmations_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_roster_confirmations" ADD CONSTRAINT "local_roster_confirmations_confirmedByUserId_fkey" FOREIGN KEY ("confirmedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_roster_confirmations" ADD CONSTRAINT "local_roster_confirmations_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;