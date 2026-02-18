/*
  Warnings:

  - You are about to drop the `ReleaseApproval` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `approvalsRequired` to the `ReleaseEvent` table without a default value. This is not possible if the table is not empty.
  - Added the required column `inviteToken` to the `Trustee` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "ReleaseApproval_releaseId_trusteeId_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "ReleaseApproval";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "Approval" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "releaseEventId" TEXT NOT NULL,
    "trusteeId" TEXT NOT NULL,
    "approvedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Approval_releaseEventId_fkey" FOREIGN KEY ("releaseEventId") REFERENCES "ReleaseEvent" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Approval_trusteeId_fkey" FOREIGN KEY ("trusteeId") REFERENCES "Trustee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DeadmanConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "checkInDays" INTEGER NOT NULL DEFAULT 30,
    "graceDays" INTEGER NOT NULL DEFAULT 7,
    "lastCheckIn" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "approvalsRequired" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "DeadmanConfig_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DeadmanConfig" ("active", "approvalsRequired", "checkInDays", "graceDays", "id", "lastCheckIn", "userId") SELECT "active", "approvalsRequired", "checkInDays", "graceDays", "id", "lastCheckIn", "userId" FROM "DeadmanConfig";
DROP TABLE "DeadmanConfig";
ALTER TABLE "new_DeadmanConfig" RENAME TO "DeadmanConfig";
CREATE UNIQUE INDEX "DeadmanConfig_userId_key" ON "DeadmanConfig"("userId");
CREATE TABLE "new_ReleaseEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "triggeredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" DATETIME,
    "approvalsRequired" INTEGER NOT NULL,
    "approvalsCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ReleaseEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ReleaseEvent" ("id", "releasedAt", "status", "triggeredAt", "userId") SELECT "id", "releasedAt", "status", "triggeredAt", "userId" FROM "ReleaseEvent";
DROP TABLE "ReleaseEvent";
ALTER TABLE "new_ReleaseEvent" RENAME TO "ReleaseEvent";
CREATE INDEX "ReleaseEvent_userId_idx" ON "ReleaseEvent"("userId");
CREATE TABLE "new_Trustee" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'TRUSTEE',
    "inviteToken" TEXT NOT NULL,
    "codeHash" TEXT,
    "shareKdfSaltB64" TEXT,
    "shareKdfIterations" INTEGER,
    "shareEncB64" TEXT,
    "shareIvB64" TEXT,
    "shareTagB64" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Trustee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Trustee" ("createdAt", "email", "id", "name", "role", "userId") SELECT "createdAt", "email", "id", "name", "role", "userId" FROM "Trustee";
DROP TABLE "Trustee";
ALTER TABLE "new_Trustee" RENAME TO "Trustee";
CREATE UNIQUE INDEX "Trustee_inviteToken_key" ON "Trustee"("inviteToken");
CREATE INDEX "Trustee_userId_idx" ON "Trustee"("userId");
CREATE INDEX "Trustee_inviteToken_idx" ON "Trustee"("inviteToken");
CREATE TABLE "new_VaultItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "encB64" TEXT NOT NULL,
    "ivB64" TEXT NOT NULL,
    "tagB64" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VaultItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_VaultItem" ("category", "createdAt", "encB64", "id", "ivB64", "tagB64", "title", "updatedAt", "userId", "version") SELECT "category", "createdAt", "encB64", "id", "ivB64", "tagB64", "title", "updatedAt", "userId", "version" FROM "VaultItem";
DROP TABLE "VaultItem";
ALTER TABLE "new_VaultItem" RENAME TO "VaultItem";
CREATE INDEX "VaultItem_userId_idx" ON "VaultItem"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Approval_trusteeId_idx" ON "Approval"("trusteeId");

-- CreateIndex
CREATE UNIQUE INDEX "Approval_releaseEventId_trusteeId_key" ON "Approval"("releaseEventId", "trusteeId");
