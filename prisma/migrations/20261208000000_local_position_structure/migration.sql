-- CreateEnum
CREATE TYPE "PositionOrganization" AS ENUM ('ACTIVE', 'OB');

-- CreateEnum
CREATE TYPE "PositionCategory" AS ENUM ('PRESIDIUM', 'SECRETARIAT', 'OFFICER');

-- AlterTable
ALTER TABLE "PositionMaster" ADD COLUMN     "organization" "PositionOrganization" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "category" "PositionCategory" NOT NULL DEFAULT 'OFFICER',
ADD COLUMN     "defaultCapacity" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "PositionYearSlot" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "positionMasterId" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PositionYearSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PositionYearSlot_localId_year_idx" ON "PositionYearSlot"("localId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "PositionYearSlot_localId_year_positionMasterId_key" ON "PositionYearSlot"("localId", "year", "positionMasterId");

-- AddForeignKey
ALTER TABLE "PositionYearSlot" ADD CONSTRAINT "PositionYearSlot_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PositionYearSlot" ADD CONSTRAINT "PositionYearSlot_positionMasterId_fkey" FOREIGN KEY ("positionMasterId") REFERENCES "PositionMaster"("id") ON DELETE RESTRICT ON UPDATE CASCADE;