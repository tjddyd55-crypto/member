-- CreateEnum
CREATE TYPE "MemberAddressKind" AS ENUM ('HOME', 'WORK', 'MAIL', 'GIFT');

-- AlterTable
ALTER TABLE "MemberProfile" ADD COLUMN     "homeFax" TEXT,
ADD COLUMN     "helpOffer" TEXT,
ADD COLUMN     "helpWanted" TEXT,
ADD COLUMN     "photoOriginalFileId" TEXT,
ADD COLUMN     "photoCropX" INTEGER,
ADD COLUMN     "photoCropY" INTEGER,
ADD COLUMN     "photoCropWidth" INTEGER,
ADD COLUMN     "photoCropHeight" INTEGER,
ADD COLUMN     "photoUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MemberCompany" ADD COLUMN     "email" TEXT,
ADD COLUMN     "businessField" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "services" TEXT,
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "MemberFamily" ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentByUserId" TEXT,
ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MemberAddress" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "memberProfileId" TEXT NOT NULL,
    "kind" "MemberAddressKind" NOT NULL,
    "postalCode" TEXT,
    "roadAddress" TEXT,
    "jibunAddress" TEXT,
    "detailAddress" TEXT,
    "sameAsKind" "MemberAddressKind",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAddress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAddress_localId_idx" ON "MemberAddress"("localId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAddress_memberProfileId_kind_key" ON "MemberAddress"("memberProfileId", "kind");

-- AddForeignKey
ALTER TABLE "MemberAddress" ADD CONSTRAINT "MemberAddress_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAddress" ADD CONSTRAINT "MemberAddress_memberProfileId_fkey" FOREIGN KEY ("memberProfileId") REFERENCES "MemberProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;