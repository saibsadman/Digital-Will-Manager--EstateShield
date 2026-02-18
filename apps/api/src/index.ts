import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";

import { authRouter } from "./routes/auth";
import { vaultRouter } from "./routes/vault";
import { deadmanRouter } from "./routes/deadman";
import trusteesRouter from "./routes/trustees";
import releaseRouter from "./routes/release";
import trusteePortalRouter from "./routes/trusteePortal";
import auditRouter from "./routes/audit";

import { startDeadmanScheduler } from "./jobs/deadman";

const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "1mb" }));

app.get("/", (_, res) => res.type("text").send("Digital Will Manager API"));
app.get("/api/health", (_, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api/vault", vaultRouter);
app.use("/api/deadman", deadmanRouter);
app.use("/api/trustees", trusteesRouter);
app.use("/api/release", releaseRouter);
app.use("/api/trustee", trusteePortalRouter);
app.use("/api/audit", auditRouter);

app.use((req, res) => {
  res.status(404).json({ error: "Not found", path: req.path });
});

app.use(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("[api] unhandled error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
);

const port = Number(process.env.PORT || 4000);

app.listen(port, () => {
  console.log(`API running on http://localhost:${port}`);
  startDeadmanScheduler();
});