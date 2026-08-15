import { createApp } from "./app";
import { env } from "./config/env";

async function main() {
  const app = createApp();

  const server = app.listen(env.port, () => {
    console.log(`[lmb-server] listening on http://localhost:${env.port}`);
    console.log(`[lmb-server] env=${env.nodeEnv}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[lmb-server] ${signal} — shutting down`);
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[lmb-server] failed to start", err);
  process.exit(1);
});
