-- STEP 07b: 회비 납부 ↔ 장부 거래 연결 (추가형)

ALTER TABLE "gathering_member_dues" ADD COLUMN "manualPayerName" TEXT;

CREATE TABLE "gathering_member_due_payments" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "dueId" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "paidAmountWon" INTEGER NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gathering_member_due_payments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "gathering_member_due_payments_transactionId_key" ON "gathering_member_due_payments"("transactionId");

CREATE UNIQUE INDEX "gathering_member_due_payments_groupId_idempotencyKey_key" ON "gathering_member_due_payments"("groupId", "idempotencyKey");

CREATE INDEX "gathering_member_due_payments_dueId_idx" ON "gathering_member_due_payments"("dueId");

CREATE UNIQUE INDEX "gathering_member_dues_manual_payer_year_key"
ON "gathering_member_dues" ("groupId", "financeYearId", "manualPayerName")
WHERE "manualPayerName" IS NOT NULL;

ALTER TABLE "gathering_member_due_payments" ADD CONSTRAINT "gathering_member_due_payments_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "gathering_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gathering_member_due_payments" ADD CONSTRAINT "gathering_member_due_payments_dueId_fkey" FOREIGN KEY ("dueId") REFERENCES "gathering_member_dues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gathering_member_due_payments" ADD CONSTRAINT "gathering_member_due_payments_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "gathering_finance_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;