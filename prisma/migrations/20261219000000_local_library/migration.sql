-- CreateTable
CREATE TABLE "LocalLibraryFolder" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "audience" "NoticeAudience" NOT NULL DEFAULT 'ALL',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "LocalLibraryFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocalLibraryFile" (
    "id" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "folderId" TEXT,
    "fileObjectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "audience" "NoticeAudience" NOT NULL DEFAULT 'ALL',
    "uploadedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "LocalLibraryFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LocalLibraryFolder_localId_parentId_deletedAt_idx" ON "LocalLibraryFolder"("localId", "parentId", "deletedAt");

-- CreateIndex
CREATE INDEX "LocalLibraryFile_localId_folderId_deletedAt_idx" ON "LocalLibraryFile"("localId", "folderId", "deletedAt");

-- CreateIndex
CREATE INDEX "LocalLibraryFile_fileObjectId_idx" ON "LocalLibraryFile"("fileObjectId");

-- AddForeignKey
ALTER TABLE "LocalLibraryFolder" ADD CONSTRAINT "LocalLibraryFolder_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalLibraryFolder" ADD CONSTRAINT "LocalLibraryFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "LocalLibraryFolder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalLibraryFile" ADD CONSTRAINT "LocalLibraryFile_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalLibraryFile" ADD CONSTRAINT "LocalLibraryFile_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "LocalLibraryFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocalLibraryFile" ADD CONSTRAINT "LocalLibraryFile_fileObjectId_fkey" FOREIGN KEY ("fileObjectId") REFERENCES "FileObject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentVersion" ADD CONSTRAINT "DocumentVersion_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileObject"("id") ON DELETE SET NULL ON UPDATE CASCADE;