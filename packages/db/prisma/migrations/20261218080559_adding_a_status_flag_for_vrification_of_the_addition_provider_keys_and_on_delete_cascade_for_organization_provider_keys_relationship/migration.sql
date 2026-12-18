-- DropForeignKey
ALTER TABLE "ProviderKeys" DROP CONSTRAINT "ProviderKeys_organizationId_fkey";

-- AlterTable
ALTER TABLE "ProviderKeys" ADD COLUMN     "status" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "ProviderKeys" ADD CONSTRAINT "ProviderKeys_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
