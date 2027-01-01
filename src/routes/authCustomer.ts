import { Router } from "express";
import { z } from "zod";
import { sql } from "../db/pool";
import { env } from "../config/env";
import { signToken } from "../lib/auth";
import { verifyFirebaseIdToken } from "../lib/firebase";
import { mapUser } from "../lib/mappers";
import { asyncHandler, requireAuth, type AuthedRequest } from "../middleware/auth";

export const authCustomerRouter = Router();

const phoneSchema = z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/, "Valid 10-digit Indian mobile required"),
});

/** Find or create the customer for a verified phone, and issue our own JWT. */
async function loginByPhone(phone: string, name?: string) {
  let users = await sql`SELECT * FROM users WHERE phone = ${phone}`;
  if (!users[0]) {
    users = await sql`
      INSERT INTO users (phone, name)
      VALUES (${phone}, ${name ?? null})
      RETURNING *
    `;
  } else if (name && !users[0].name) {
    users = await sql`
      UPDATE users SET name = ${name} WHERE phone = ${phone} RETURNING *
    `;
  }
  const user = users[0];
  if (user.status === "blocked") return null;
  const token = signToken({
    sub: String(user.id),
    role: "customer",
    phone: String(user.phone),
  });
  return { token, user: mapUser(user) };
}

/** Tells the website which OTP flow to use. */
authCustomerRouter.get("/otp/config", (_req, res) => {
  res.json({ ok: true, provider: env.firebaseProjectId ? "firebase" : "demo" });
});

/** Firebase phone OTP: the browser verifies the SMS code, we verify Firebase's ID token. */
authCustomerRouter.post(
  "/firebase",
  asyncHandler(async (req, res) => {
    const schema = z.object({
      idToken: z.string().min(20),
      name: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Missing Firebase token" });
      return;
    }
    if (!env.firebaseProjectId) {
      res.status(503).json({ ok: false, error: "Firebase login is not configured" });
      return;
    }

    let claims;
    try {
      claims = await verifyFirebaseIdToken(parsed.data.idToken);
    } catch (err) {
      console.warn("[auth] firebase token rejected", err);
      res.status(401).json({ ok: false, error: "OTP verification failed. Please try again." });
      return;
    }

    const digits = String(claims.phone_number ?? "").replace(/\D/g, "");
    if (!digits.startsWith("91") || digits.length !== 12) {
      res.status(400).json({ ok: false, error: "Only Indian (+91) mobile numbers are supported" });
      return;
    }
    const phone = digits.slice(-10);

    const result = await loginByPhone(phone, parsed.data.name);
    if (!result) {
      res.status(403).json({ ok: false, error: "This account is blocked" });
      return;
    }
    res.json({ ok: true, ...result });
  }),
);

/** Demo OTP routes are turned off once Firebase is configured. */
function demoOtpEnabled(res: import("express").Response) {
  if (!env.firebaseProjectId) return true;
  res.status(410).json({ ok: false, error: "Use Firebase OTP login" });
  return false;
}

authCustomerRouter.post(
  "/otp/request",
  asyncHandler(async (req, res) => {
    if (!demoOtpEnabled(res)) return;
    const parsed = phoneSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message });
      return;
    }
    const { phone } = parsed.data;
    const settings = await sql`SELECT data FROM store_settings WHERE id = 1`;
    const data = (settings[0]?.data ?? {}) as Record<string, unknown>;
    const demoMode = data.otpDemoMode !== false;
    const code = demoMode
      ? String(data.otpFixedCode ?? "123456")
      : String(Math.floor(100000 + Math.random() * 900000));

    await sql`
      INSERT INTO otp_codes (phone, code, expires_at)
      VALUES (${phone}, ${code}, NOW() + INTERVAL '10 minutes')
      ON CONFLICT (phone) DO UPDATE SET code = EXCLUDED.code, expires_at = EXCLUDED.expires_at
    `;

    res.json({
      ok: true,
      message: demoMode ? "OTP sent (demo mode)" : "OTP sent",
      ...(demoMode ? { demoCode: code } : {}),
    });
  }),
);

authCustomerRouter.post(
  "/otp/verify",
  asyncHandler(async (req, res) => {
    if (!demoOtpEnabled(res)) return;
    const schema = phoneSchema.extend({
      code: z.string().min(4).max(8),
      name: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message });
      return;
    }
    const { phone, code, name } = parsed.data;

    const rows = await sql`
      SELECT code, expires_at FROM otp_codes WHERE phone = ${phone}
    `;
    const row = rows[0] as { code: string; expires_at: string } | undefined;
    if (!row || row.code !== code) {
      res.status(401).json({ ok: false, error: "Invalid OTP" });
      return;
    }
    if (new Date(row.expires_at).getTime() < Date.now()) {
      res.status(401).json({ ok: false, error: "OTP expired" });
      return;
    }

    await sql`DELETE FROM otp_codes WHERE phone = ${phone}`;

    const result = await loginByPhone(phone, name);
    if (!result) {
      res.status(403).json({ ok: false, error: "This account is blocked" });
      return;
    }
    res.json({ ok: true, ...result });
  }),
);

authCustomerRouter.get(
  "/me",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`SELECT * FROM users WHERE id = ${req.user!.sub}`;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "User not found" });
      return;
    }
    res.json({ ok: true, user: mapUser(rows[0]) });
  }),
);

authCustomerRouter.patch(
  "/me",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(1).optional(),
      email: z.string().email().optional().nullable(),
      profile: z.record(z.string(), z.unknown()).optional(),
      address: z.record(z.string(), z.unknown()).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid body" });
      return;
    }
    const { name, email, profile, address } = parsed.data;
    const rows = await sql`
      UPDATE users SET
        name = COALESCE(${name ?? null}, name),
        email = COALESCE(${email ?? null}, email),
        profile = COALESCE(${profile ? JSON.stringify(profile) : null}::jsonb, profile),
        address = COALESCE(${address ? JSON.stringify(address) : null}::jsonb, address)
      WHERE id = ${req.user!.sub}
      RETURNING *
    `;
    res.json({ ok: true, user: mapUser(rows[0]) });
  }),
);
