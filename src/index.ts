import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import syncRouter from "./routes/sync";
import asyncRouter from "./routes/async";
import { initQueue } from "./queue/queue";
import { log } from "./utils/logger";

const app = express();
const PORT = parseInt(process.env.PORT || "3000");

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Health
app.get("/health", (_req, res) => {
  res.json({ status: "ok", ts: new Date().toISOString() });
});

// AI routes
app.use("/ai", syncRouter);
app.use("/ai", asyncRouter);

// 404
app.use((_req, res) => res.status(404).json({ error: "Not found" }));

// Error handler
app.use((err: any, _req: any, res: any, _next: any) => {
  log("error", "Express error", { error: err.message });
  res.status(500).json({ error: "Internal server error" });
});

async function main() {
  await initQueue();

  app.listen(PORT, () => {
    log("info", `Server running on :${PORT}`, {
      provider: process.env.LLM_PROVIDER,
      model: process.env.LLM_MODEL
    });
  });
}

main().catch(err => {
  log("error", "Startup failed", { error: err.message });
  process.exit(1);
});