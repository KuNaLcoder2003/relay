-- AddForeignKey
ALTER TABLE "ProviderKeys" ADD CONSTRAINT "ProviderKeys_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
