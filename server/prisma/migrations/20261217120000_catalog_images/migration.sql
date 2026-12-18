-- Photos of properties and room types, added by admins. They exist only in this portal: the
-- inventory source (HotSoft) is never sent them. "roomTypeId" is null for a property's own photos.
CREATE TABLE "CatalogImage" (
    "id" TEXT NOT NULL,
    "resortId" TEXT NOT NULL,
    "roomTypeId" TEXT,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CatalogImage_resortId_roomTypeId_position_idx" ON "CatalogImage"("resortId", "roomTypeId", "position");
CREATE INDEX "CatalogImage_uploadedById_idx" ON "CatalogImage"("uploadedById");

ALTER TABLE "CatalogImage" ADD CONSTRAINT "CatalogImage_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Same posture as the other tables: Prisma (postgres role) bypasses RLS; the PostgREST API roles get nothing.
ALTER TABLE "CatalogImage" ENABLE ROW LEVEL SECURITY;
