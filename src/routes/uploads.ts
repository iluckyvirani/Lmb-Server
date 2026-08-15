import { Router } from "express";
import { createHash } from "crypto";
import { z } from "zod";
import { env } from "../config/env";
import { asyncHandler, requireAuth, type AuthedRequest } from "../middleware/auth";

export const uploadsRouter = Router();

function cloudinaryConfigured() {
  return Boolean(
    env.cloudinaryCloudName &&
      env.cloudinaryApiKey &&
      env.cloudinaryApiSecret,
  );
}

function signParams(params: Record<string, string | number>, apiSecret: string) {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

uploadsRouter.get(
  "/cloudinary-status",
  asyncHandler(async (_req, res) => {
    res.json({
      ok: true,
      configured: cloudinaryConfigured(),
      cloudName: cloudinaryConfigured() ? env.cloudinaryCloudName : null,
    });
  }),
);

/** Signed upload params — secret stays on server; used by admin + vendor UIs */
uploadsRouter.post(
  "/cloudinary-sign",
  requireAuth("admin", "vendor"),
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!cloudinaryConfigured()) {
      res.status(503).json({
        ok: false,
        error:
          "Cloudinary not configured on server. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET in server/.env",
      });
      return;
    }

    const parsed = z
      .object({
        folder: z.string().min(1).max(120).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid folder" });
      return;
    }

    const folder = (parsed.data.folder ?? "lmb/uploads").replace(
      /[^a-zA-Z0-9/_-]/g,
      "",
    );
    const timestamp = Math.round(Date.now() / 1000);
    const signature = signParams(
      { folder, timestamp },
      env.cloudinaryApiSecret,
    );

    res.json({
      ok: true,
      cloudName: env.cloudinaryCloudName,
      apiKey: env.cloudinaryApiKey,
      timestamp,
      signature,
      folder,
    });
  }),
);
