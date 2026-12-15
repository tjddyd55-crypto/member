-- AlterTable
ALTER TABLE "DocumentProcessingJob" ADD COLUMN     "versionId" TEXT,
ADD COLUMN     "pageFrom" INTEGER,
ADD COLUMN     "pageTo" INTEGER,
ADD COLUMN     "fileName" TEXT;

-- CreateTable
CREATE TABLE "DocumentExtractedPage" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "pageNo" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentExtractedPage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentProcessingJob_versionId_idx" ON "DocumentProcessingJob"("versionId");

-- CreateIndex
CREATE INDEX "DocumentExtractedPage_localId_versionId_idx" ON "DocumentExtractedPage"("localId", "versionId");

-- CreateIndex
CREATE INDEX "DocumentExtractedPage_jobId_idx" ON "DocumentExtractedPage"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentExtractedPage_versionId_pageNo_key" ON "DocumentExtractedPage"("versionId", "pageNo");

-- AddForeignKey
ALTER TABLE "DocumentProcessingJob" ADD CONSTRAINT "DocumentProcessingJob_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentExtractedPage" ADD CONSTRAINT "DocumentExtractedPage_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentExtractedPage" ADD CONSTRAINT "DocumentExtractedPage_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DocumentVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentExtractedPage" ADD CONSTRAINT "DocumentExtractedPage_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "DocumentProcessingJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;