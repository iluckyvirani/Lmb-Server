import { Router } from "express";
import { pingDatabase } from "../db/pool";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.json({
    ok: true,
    service: "lmb-server",
    time: new Date().toISOString(),
    hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
    hasJwtSecret: Boolean(process.env.JWT_SECRET),
    hasFirebase: Boolean(process.env.FIREBASE_PROJECT_ID),
    hasCloudinary: Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET,
    ),
  });
});

healthRouter.get("/db", async (_req, res) => {
  try {
    const row = await pingDatabase();
    res.json({
      ok: true,
      database: "neon",
      now: row.now,
      version: row.version,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database unreachable";
    console.error("[health/db]", message);
    res.status(503).json({ ok: false, error: message });
  }
});
