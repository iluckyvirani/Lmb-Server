import { Router } from "express";
import { z } from "zod";
import { sql } from "../../db/pool";
import { comparePassword, signToken } from "../../lib/auth";
import { asyncHandler, requireAuth, type AuthedRequest } from "../../middleware/auth";

export const adminAuthRouter = Router();

function mapAdmin(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active,
    lastActiveAt: row.last_active_at,
    createdAt: row.created_at,
  };
}

adminAuthRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid payload" });
      return;
    }
    const rows = await sql`
      SELECT * FROM admin_users WHERE email = ${parsed.data.email.toLowerCase()}
    `;
    const row = rows[0];
    if (
      !row ||
      !row.active ||
      !(await comparePassword(parsed.data.password, String(row.password_hash)))
    ) {
      res.status(401).json({ ok: false, error: "Invalid email or password" });
      return;
    }
    await sql`UPDATE admin_users SET last_active_at = NOW() WHERE id = ${row.id}`;
    const token = signToken({
      sub: String(row.id),
      role: "admin",
      email: String(row.email),
      adminRole: String(row.role),
    });
    res.json({ ok: true, token, admin: mapAdmin(row) });
  }),
);

adminAuthRouter.get(
  "/me",
  requireAuth("admin"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`SELECT * FROM admin_users WHERE id = ${req.user!.sub}`;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Admin not found" });
      return;
    }
    res.json({ ok: true, admin: mapAdmin(rows[0]) });
  }),
);

export { mapAdmin };
