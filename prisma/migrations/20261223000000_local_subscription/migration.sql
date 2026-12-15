-- STEP15: 로컬 단체 이용권 (추가형)
CREATE TYPE "LocalSubscriptionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');
CREATE TYPE "LocalSubscriptionSource" AS ENUM ('PAID', 'COMPLIMENTARY', 'TRIAL');

CREATE TABLE "local_subscriptions" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "status" "LocalSubscriptionStatus" NOT NULL,
    "source" "LocalSubscriptionSource" NOT NULL,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "startsAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "storageQuotaBytes" BIGINT NOT NULL DEFAULT 50000000000,
    "note" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "local_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "local_subscriptions_idempotencyKey_key" ON "local_subscriptions"("idempotencyKey");
CREATE INDEX "local_subscriptions_localId_status_idx" ON "local_subscriptions"("localId", "status");
ALTER TABLE "local_subscriptions" ADD CONSTRAINT "local_subscriptions_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
