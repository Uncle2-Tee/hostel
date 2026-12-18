ALTER TABLE "MaintenanceRequest"
ADD COLUMN "studentId" TEXT;

CREATE INDEX "MaintenanceRequest_studentId_createdAt_idx"
ON "MaintenanceRequest"("studentId", "createdAt");

ALTER TABLE "MaintenanceRequest"
ADD CONSTRAINT "MaintenanceRequest_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
