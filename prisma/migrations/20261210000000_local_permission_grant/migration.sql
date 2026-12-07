-- CreateTable
CREATE TABLE "local_permission_grants" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "permissionKey" TEXT NOT NULL,
    "grantedByUserId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "local_permission_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "local_permission_grants_localId_membershipId_permissionKey_idx" ON "local_permission_grants"("localId", "membershipId", "permissionKey");

-- CreateIndex
CREATE INDEX "local_permission_grants_localId_createdAt_idx" ON "local_permission_grants"("localId", "createdAt");

-- AddForeignKey
ALTER TABLE "local_permission_grants" ADD CONSTRAINT "local_permission_grants_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_permission_grants" ADD CONSTRAINT "local_permission_grants_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "LocalMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_permission_grants" ADD CONSTRAINT "local_permission_grants_grantedByUserId_fkey" FOREIGN KEY ("grantedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "local_permission_grants" ADD CONSTRAINT "local_permission_grants_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;