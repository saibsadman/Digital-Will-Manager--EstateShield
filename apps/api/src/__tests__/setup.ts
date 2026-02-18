import { vi } from "vitest";

// Bypass auth in route tests
vi.mock("../middleware/auth", () => {
  const passthrough = (req: any, _res: any, next: any) => {
    req.userId = "test_user";
    next();
  };
  return { requireAuth: passthrough, auth: passthrough };
});

// Mock prisma so tests don’t need a real DB
vi.mock("../lib/db", () => {
  const prisma = {
    auditEvent: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    trustee: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    deadmanConfig: { findUnique: vi.fn() },
    releaseEvent: { findFirst: vi.fn(), create: vi.fn() },
    vaultItem: { findMany: vi.fn(), create: vi.fn(), findFirst: vi.fn(), update: vi.fn(), delete: vi.fn() },
    vaultAttachment: { findMany: vi.fn(), create: vi.fn(), findFirst: vi.fn(), delete: vi.fn() },
  };
  return { prisma };
});