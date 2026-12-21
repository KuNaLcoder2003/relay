-- CreateTable
CREATE TABLE "RelayTeamKeys" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "lastKeyHash" TEXT,
    "keyHash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RelayTeamKeys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RelayTeamKeys_teamId_key" ON "RelayTeamKeys"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "RelayTeamKeys_keyHash_key" ON "RelayTeamKeys"("keyHash");

-- CreateIndex
CREATE INDEX "RelayTeamKeys_keyHash_idx" ON "RelayTeamKeys"("keyHash");

-- CreateIndex
CREATE INDEX "RelayTeamKeys_teamId_idx" ON "RelayTeamKeys"("teamId");

-- AddForeignKey
ALTER TABLE "RelayTeamKeys" ADD CONSTRAINT "RelayTeamKeys_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
