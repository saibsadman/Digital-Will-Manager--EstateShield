import { prisma } from "../lib/db";
import { ReleaseStatus } from "@prisma/client";

const CHECK_EVERY_MS = 60_000; // 1 minute
let running = false;

export async function runDeadmanCheck() {
  if (running) return { scanned: 0, triggered: 0, skippedRunning: true };
  running = true;

  try {
    const now = Date.now();

    const configs = await prisma.deadmanConfig.findMany({
      where: { active: true },
      select: {
        userId: true,
        lastCheckIn: true,
        checkInDays: true,
        graceDays: true,
        approvalsRequired: true,
      },
    });

    let triggered = 0;

    for (const cfg of configs) {
      const dueMs = (cfg.checkInDays + cfg.graceDays) * 24 * 60 * 60 * 1000;
      const deadline = cfg.lastCheckIn.getTime() + dueMs;

      if (now < deadline) continue;

      // If there's already an ACTIVE or RELEASED release, don't create another
      const existing = await prisma.releaseEvent.findFirst({
        where: {
          userId: cfg.userId,
          status: { in: [ReleaseStatus.ACTIVE, ReleaseStatus.RELEASED] },
        },
        orderBy: { triggeredAt: "desc" },
        select: { id: true, status: true },
      });

      if (existing) continue;

      // Create ACTIVE release (approvalsRequired is required in your schema)
      await prisma.releaseEvent.create({
        data: {
          userId: cfg.userId,
          status: ReleaseStatus.ACTIVE,
          approvalsRequired: cfg.approvalsRequired,
          triggeredAt: new Date(),
        },
      });

      triggered++;
      console.log(
        `[deadman] Triggered ACTIVE release for userId=${cfg.userId} approvalsRequired=${cfg.approvalsRequired}`
      );
    }

    return { scanned: configs.length, triggered, skippedRunning: false };
  } finally {
    running = false;
  }
}

export function startDeadmanScheduler() {
  runDeadmanCheck().catch((e) =>
    console.error("[deadman] initial check failed", e)
  );

  setInterval(() => {
    runDeadmanCheck().catch((e) =>
      console.error("[deadman] scheduled check failed", e)
    );
  }, CHECK_EVERY_MS);

  console.log("[deadman] scheduler started (every 60s)");
}