-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('BYLAW', 'ELECTION', 'ACCOUNTING', 'COMMENDATION', 'TRAVEL', 'CONDOLENCE', 'SCHOLARSHIP', 'BUILDING_FUND', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentVersionStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "DocumentArticleNodeKind" AS ENUM ('CHAPTER', 'ARTICLE', 'PARAGRAPH', 'ITEM', 'SUPPLEMENT');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "organization" "PositionOrganization" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "kind" "DocumentKind" NOT NULL DEFAULT 'BYLAW';

-- AlterTable
ALTER TABLE "DocumentVersion" ADD COLUMN     "status" "DocumentVersionStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "DocumentArticle" ADD COLUMN     "versionId" TEXT,
ADD COLUMN     "parentId" TEXT,
ADD COLUMN     "nodeKind" "DocumentArticleNodeKind" NOT NULL DEFAULT 'ARTICLE',
ADD COLUMN     "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DocumentEffectiveDate" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "effectiveOn" DATE NOT NULL,
    "isTransitional" BOOLEAN NOT NULL DEFAULT false,
    "note" VARCHAR(200),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentEffectiveDate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Document_localId_organization_kind_deletedAt_idx" ON "Document"("localId", "organization", "kind", "deletedAt");

-- CreateIndex
CREATE INDEX "DocumentVersion_documentId_isCurrent_idx" ON "DocumentVersion"("documentId", "isCurrent");

-- CreateIndex
CREATE INDEX "DocumentArticle_versionId_sortOrder_idx" ON "DocumentArticle"("versionId", "sortOrder");

-- CreateIndex
CREATE INDEX "DocumentArticle_parentId_idx" ON "DocumentArticle"("parentId");

-- CreateIndex
CREATE INDEX "DocumentEffectiveDate_versionId_sortOrder_idx" ON "DocumentEffectiveDate"("versionId", "sortOrder");

-- CreateIndex
CREATE INDEX "DocumentEffectiveDate_localId_versionId_idx" ON "DocumentEffectiveDate"("localId", "versionId");

-- AddForeignKey
ALTER TABLE "DocumentArticle" ADD CONSTRAINT "DocumentArticle_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentArticle" ADD CONSTRAINT "DocumentArticle_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "DocumentArticle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentEffectiveDate" ADD CONSTRAINT "DocumentEffectiveDate_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentEffectiveDate" ADD CONSTRAINT "DocumentEffectiveDate_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;