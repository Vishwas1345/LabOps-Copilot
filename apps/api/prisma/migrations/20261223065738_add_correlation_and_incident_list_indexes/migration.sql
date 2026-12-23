-- CreateIndex
CREATE INDEX "Incident_createdAt_id_idx" ON "Incident"("createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "OperationalEvent_type_occurredAt_idx" ON "OperationalEvent"("type", "occurredAt");
