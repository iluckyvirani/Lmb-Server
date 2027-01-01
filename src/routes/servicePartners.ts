import { Router } from "express";
import { z } from "zod";
import { sql } from "../db/pool";
import { newId } from "../lib/ids";
import { param } from "../lib/params";
import { asyncHandler, requireAuth } from "../middleware/auth";

export const servicePartnersPublicRouter = Router();
export const servicePartnersAdminRouter = Router();

function mapPartner(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    experienceYears: Number(row.experience_years ?? 0),
    experienceNotes: row.experience_notes,
    bio: row.bio,
    serviceCategories: row.service_categories ?? [],
    status: row.status,
    verified: Boolean(row.verified),
    reviewNote: row.review_note,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

const applySchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(10),
  addressLine1: z.string().min(3),
  addressLine2: z.string().optional(),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().regex(/^\d{6}$/),
  experienceYears: z.number().int().min(0).max(60),
  experienceNotes: z.string().optional(),
  bio: z.string().optional(),
  serviceCategories: z.array(z.string().min(1)).min(1),
});

/** Public apply — no login. Goes to admin for manual verification. */
servicePartnersPublicRouter.post(
  "/apply",
  asyncHandler(async (req, res) => {
    const parsed = applySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid application",
      });
      return;
    }
    const d = parsed.data;
    const existing = await sql`
      SELECT id, status FROM service_partners WHERE lower(email) = ${d.email.toLowerCase()}
    `;
    if (existing[0]) {
      res.status(409).json({
        ok: false,
        error:
          existing[0].status === "pending"
            ? "An application with this email is already pending review."
            : "This email is already registered as a service partner.",
      });
      return;
    }

    const id = newId("sp");
    const rows = await sql`
      INSERT INTO service_partners (
        id, name, email, phone, address_line1, address_line2, city, state, pincode,
        experience_years, experience_notes, bio, service_categories, status, verified
      ) VALUES (
        ${id}, ${d.name.trim()}, ${d.email.toLowerCase()}, ${d.phone.trim()},
        ${d.addressLine1.trim()}, ${d.addressLine2?.trim() ?? ""},
        ${d.city.trim()}, ${d.state.trim()}, ${d.pincode},
        ${d.experienceYears}, ${d.experienceNotes?.trim() ?? ""}, ${d.bio?.trim() ?? ""},
        ${JSON.stringify(d.serviceCategories)}, 'pending', false
      )
      RETURNING *
    `;

    res.status(201).json({
      ok: true,
      message:
        "Application submitted. Luxury Wedding admin will verify your profile for the selected services.",
      partner: mapPartner(rows[0]),
    });
  }),
);

servicePartnersAdminRouter.get(
  "/",
  requireAuth("admin"),
  asyncHandler(async (req, res) => {
    const status = String(req.query.status ?? "");
    const rows = await sql`
      SELECT * FROM service_partners
      WHERE (${status} = '' OR status = ${status})
      ORDER BY
        CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
        created_at DESC
    `;
    res.json({ ok: true, partners: rows.map((r) => mapPartner(r)) });
  }),
);

servicePartnersAdminRouter.patch(
  "/:id",
  requireAuth("admin"),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z.enum(["pending", "approved", "rejected"]).optional(),
      reviewNote: z.string().optional(),
      verified: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid body" });
      return;
    }
    const d = parsed.data;
    const verified =
      d.verified ??
      (d.status === "approved" ? true : d.status === "rejected" ? false : null);

    const id = param(req, "id");
    const rows = await sql`
      UPDATE service_partners SET
        status = COALESCE(${d.status ?? null}, status),
        review_note = COALESCE(${d.reviewNote ?? null}, review_note),
        verified = COALESCE(${verified}, verified),
        reviewed_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, partner: mapPartner(rows[0]) });
  }),
);
