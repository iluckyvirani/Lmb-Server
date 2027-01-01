import { Router } from "express";
import { sql } from "../db/pool";
import { mapBanner, mapCategory, mapProduct, mapVendor } from "../lib/mappers";
import { asyncHandler } from "../middleware/auth";
import {
  MOCK_SERVICES,
  SERVICE_CATEGORIES,
} from "../data/mockServices";

export const catalogRouter = Router();

catalogRouter.get(
  "/categories",
  asyncHandler(async (_req, res) => {
    const rows = await sql`
      SELECT * FROM categories WHERE visible = true ORDER BY sort_order ASC, label ASC
    `;
    res.json({ ok: true, categories: rows.map(mapCategory) });
  }),
);

catalogRouter.get(
  "/banners",
  asyncHandler(async (req, res) => {
    const placement = String(req.query.placement ?? "").trim();
    const rows = await sql`
      SELECT * FROM banners
      WHERE status = 'live'
        AND publish_at <= CURRENT_DATE
        AND (unpublish_at IS NULL OR unpublish_at >= CURRENT_DATE)
        AND (${placement} = '' OR placement = ${placement})
      ORDER BY sort_order ASC
    `;
    res.json({ ok: true, banners: rows.map(mapBanner) });
  }),
);

catalogRouter.get(
  "/products",
  asyncHandler(async (req, res) => {
    const q = String(req.query.q ?? "").trim();
    const category = String(req.query.category ?? "").trim();
    const subcategory = String(req.query.subcategory ?? "").trim();
    const vendorId = String(req.query.vendorId ?? "").trim();
    const featured = req.query.featured === "true";
    const limit = Math.min(Number(req.query.limit ?? 48) || 48, 100);

    let rows;
    if (q) {
      const like = `%${q}%`;
      rows = await sql`
        SELECT p.*, v.name AS vendor_name
        FROM products p
        JOIN vendors v ON v.id = p.vendor_id
        WHERE p.status IN ('active', 'published')
          AND (p.title ILIKE ${like} OR p.description ILIKE ${like} OR p.tags::text ILIKE ${like})
          AND (${category} = '' OR p.category = ${category})
          AND (${subcategory} = '' OR p.subcategory = ${subcategory})
          AND (${vendorId} = '' OR p.vendor_id = ${vendorId})
          AND (${featured ? 1 : 0} = 0 OR p.featured = true)
        ORDER BY p.featured DESC, p.created_at DESC
        LIMIT ${limit}
      `;
    } else {
      rows = await sql`
        SELECT p.*, v.name AS vendor_name
        FROM products p
        JOIN vendors v ON v.id = p.vendor_id
        WHERE p.status IN ('active', 'published')
          AND (${category} = '' OR p.category = ${category})
          AND (${subcategory} = '' OR p.subcategory = ${subcategory})
          AND (${vendorId} = '' OR p.vendor_id = ${vendorId})
          AND (${featured ? 1 : 0} = 0 OR p.featured = true)
        ORDER BY p.featured DESC, p.created_at DESC
        LIMIT ${limit}
      `;
    }

    res.json({ ok: true, products: rows.map(mapProduct) });
  }),
);

catalogRouter.get(
  "/products/:idOrSlug",
  asyncHandler(async (req, res) => {
    const key = req.params.idOrSlug;
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name
      FROM products p
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ${key} OR p.slug = ${key}
      LIMIT 1
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Product not found" });
      return;
    }
    res.json({ ok: true, product: mapProduct(rows[0]) });
  }),
);

catalogRouter.get(
  "/vendors",
  asyncHandler(async (_req, res) => {
    const rows = await sql`
      SELECT v.*,
        (SELECT COUNT(*)::int FROM products p WHERE p.vendor_id = v.id AND p.status IN ('active','published')) AS product_count
      FROM vendors v
      WHERE v.status = 'approved'
      ORDER BY v.verified DESC, v.rating DESC
    `;
    const vendors = rows.map((r) =>
      mapVendor(r, {
        products: Number(r.product_count ?? 0),
        services: MOCK_SERVICES.filter((s) => s.vendorId === r.id).length,
      }),
    );
    res.json({ ok: true, vendors });
  }),
);

catalogRouter.get(
  "/vendors/:idOrSlug",
  asyncHandler(async (req, res) => {
    const key = req.params.idOrSlug;
    const rows = await sql`
      SELECT v.*,
        (SELECT COUNT(*)::int FROM products p WHERE p.vendor_id = v.id AND p.status IN ('active','published')) AS product_count
      FROM vendors v
      WHERE v.id = ${key} OR v.slug = ${key}
      LIMIT 1
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Vendor not found" });
      return;
    }
    const vendor = mapVendor(rows[0], {
      products: Number(rows[0].product_count ?? 0),
      services: MOCK_SERVICES.filter((s) => s.vendorId === rows[0].id).length,
    });
    res.json({ ok: true, vendor });
  }),
);

catalogRouter.get("/service-categories", (_req, res) => {
  res.json({ ok: true, categories: SERVICE_CATEGORIES, mock: true });
});
