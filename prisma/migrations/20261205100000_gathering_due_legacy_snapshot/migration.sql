-- AlterTable
ALTER TABLE "gathering_member_dues" ADD COLUMN "legacyAmountWon" INTEGER;
ALTER TABLE "gathering_member_dues" ADD COLUMN "legacyPaidAmountWon" INTEGER;
ALTER TABLE "gathering_member_dues" ADD COLUMN "legacyPaidAt" TIMESTAMP(3);