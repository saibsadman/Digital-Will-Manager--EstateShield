import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

import auditRouter from "../routes/audit";
import trusteesRouter from "../routes/trustees";
import releaseRouter from "../routes/release";
import { vaultRouter } from "../routes/vault";
import { prisma } from "../lib/db";

function makeApp() {
  const app = express();
  app.use(express.json());

  app.use("/api/audit", auditRouter);
  app.use("/api/trustees", trusteesRouter);
  app.use("/api/release", releaseRouter);
  app.use("/api/vault", vaultRouter);

  return app;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("API route smoke tests (mocked DB + mocked auth)", () => {
  it("GET /api/audit/recent returns events", async () => {
    (prisma as any).auditEvent.findMany.mockResolvedValueOnce([
      {
        id: "e1",
        createdAt: new Date("2024-01-01T00:00:00.000Z"),
        action: "auth.login",
        metaJson: "{}",
        ip: null,
        userAgent: null,
        prevHash: "GENESIS",
        hash: "h1",
      },
    ]);

    const res = await request(makeApp())
      .get("/api/audit/recent")
      .set("Authorization", "Bearer test");

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.events).toHaveLength(1);
    expect(res.body.events[0].action).toBe("auth.login");
  });

  it("GET /api/trustees returns trustee list", async () => {
    (prisma as any).trustee.findMany.mockResolvedValueOnce([
      { id: "t1", name: "Alice", email: "a@example.com", role: "TRUSTEE", inviteToken: "tok", createdAt: new Date(), codeHash: null },
    ]);

    const res = await request(makeApp())
      .get("/api/trustees")
      .set("Authorization", "Bearer test");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].email).toBe("a@example.com");
  });

  it("POST /api/trustees creates a trustee", async () => {
    (prisma as any).trustee.create.mockResolvedValueOnce({
      id: "t2",
      name: "Bob",
      email: "b@example.com",
      role: "TRUSTEE",
      inviteToken: "tok2",
      createdAt: new Date(),
    });

    const res = await request(makeApp())
      .post("/api/trustees")
      .set("Authorization", "Bearer test")
      .send({ email: "b@example.com", name: "Bob" });

    expect(res.status).toBe(200);
    expect(res.body.email).toBe("b@example.com");
    expect(res.body.inviteToken).toBeTruthy();
  });

  it("GET /api/vault/items returns items", async () => {
    (prisma as any).vaultItem.findMany.mockResolvedValueOnce([
      {
        id: "v1",
        title: "Gmail",
        category: "credentials",
        encB64: "x",
        ivB64: "y",
        tagB64: "z",
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
      },
    ]);

    const res = await request(makeApp())
      .get("/api/vault/items")
      .set("Authorization", "Bearer test");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].title).toBe("Gmail");
  });
});