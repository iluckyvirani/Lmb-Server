import { Router } from "express";
import { z } from "zod";
import { sql } from "../../db/pool";
import { comparePassword, hashPassword, signToken } from "../../lib/auth";
import { mapVendor } from "../../lib/mappers";
import { newId, slugify } from "../../lib/ids";
import { asyncHandler, requireAuth, type AuthedRequest } from "../../middleware/auth";

export const vendorAuthRouter = Router();

vendorAuthRouter.post(
  "/register",
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      phone: z.string().min(10),
      password: z.string().min(6),
      category: z.string().min(1),
      subcategory: z.string().optional(),
      city: z.string().optional(),
      bio: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message });
      return;
    }
    const d = parsed.data;
    const existing = await sql`SELECT id FROM vendors WHERE email = ${d.email.toLowerCase()}`;
    if (existing[0]) {
      res.status(409).json({ ok: false, error: "Email already registered" });
      return;
    }

    const id = newId("v");
    const baseSlug = slugify(d.name) || id;
    let slug = baseSlug;
    let n = 1;
    while (true) {
      const clash = await sql`SELECT id FROM vendors WHERE slug = ${slug}`;
      if (!clash[0]) break;
      slug = `${baseSlug}-${n++}`;
    }

    const passwordHash = await hashPassword(d.password);
    const rows = await sql`
      INSERT INTO vendors (
        id, slug, name, email, phone, password_hash, category, subcategory, city, bio, status
      ) VALUES (
        ${id}, ${slug}, ${d.name}, ${d.email.toLowerCase()}, ${d.phone}, ${passwordHash},
        ${d.category}, ${d.subcategory ?? ""}, ${d.city ?? ""}, ${d.bio ?? ""}, 'pending'
      )
      RETURNING *
    `;

    const vendor = mapVendor(rows[0]);
    const token = signToken({
      sub: String(rows[0].id),
      role: "vendor",
      email: String(rows[0].email),
    });
    res.status(201).json({ ok: true, token, vendor });
  }),
);

vendorAuthRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid credentials payload" });
      return;
    }
    const rows = await sql`
      SELECT * FROM vendors WHERE email = ${parsed.data.email.toLowerCase()}
    `;
    const row = rows[0];
    if (!row || !(await comparePassword(parsed.data.password, String(row.password_hash)))) {
      res.status(401).json({ ok: false, error: "Invalid email or password" });
      return;
    }
    if (row.status === "suspended" || row.status === "rejected") {
      res.status(403).json({ ok: false, error: `Vendor ${row.status}` });
      return;
    }
    const token = signToken({
      sub: String(row.id),
      role: "vendor",
      email: String(row.email),
    });
    res.json({ ok: true, token, vendor: mapVendor(row) });
  }),
);

vendorAuthRouter.get(
  "/me",
  requireAuth("vendor"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`SELECT * FROM vendors WHERE id = ${req.user!.sub}`;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Vendor not found" });
      return;
    }
    res.json({ ok: true, vendor: mapVendor(rows[0]) });
  }),
);
