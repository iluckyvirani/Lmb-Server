import { Router } from "express";
import { z } from "zod";
import { sql } from "../../db/pool";
import {
  ORDER_ADVANCE,
  buildProductTimeline,
  hashPassword,
  statusLabel,
} from "../../lib/auth";
import { mapProduct, mapVendor } from "../../lib/mappers";
import { newId, slugify } from "../../lib/ids";
import { param } from "../../lib/params";
import { asyncHandler, requireAuth, type AuthedRequest } from "../../middleware/auth";
import {
  MOCK_SERVICES,
  vendorServiceFlags,
} from "../../data/mockServices";
import { advanceBooking, listBookings } from "../../lib/bookings";
import { loadOrder } from "../checkout";
import { vendorAuthRouter } from "./auth";

export const vendorRouter = Router();

vendorRouter.use("/auth", vendorAuthRouter);

const vendorOnly = requireAuth("vendor");

vendorRouter.get(
  "/dashboard",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const vid = req.user!.sub;
    const products = await sql`
      SELECT COUNT(*)::int AS c FROM products WHERE vendor_id = ${vid}
    `;
    const openShipments = await sql`
      SELECT COUNT(*)::int AS c FROM order_shipments
      WHERE vendor_id = ${vid} AND status NOT IN ('delivered', 'cancelled')
    `;
    const revenue = await sql`
      SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0)::int AS total
      FROM order_items oi
      JOIN order_shipments s ON s.id = oi.shipment_id
      WHERE s.vendor_id = ${vid} AND s.status = 'delivered'
    `;
    const payouts = await sql`
      SELECT COALESCE(SUM(amount), 0)::int AS total FROM payouts
      WHERE vendor_id = ${vid} AND status IN ('scheduled', 'processing')
    `;
    const bookings = await listBookings({ vendorId: vid });

    res.json({
      ok: true,
      dashboard: {
        products: Number(products[0]?.c ?? 0),
        openOrders: Number(openShipments[0]?.c ?? 0),
        deliveredRevenue: Number(revenue[0]?.total ?? 0),
        pendingPayouts: Number(payouts[0]?.total ?? 0),
        openBookings: bookings.filter((b) => b.status !== "completed").length,
      },
    });
  }),
);

vendorRouter.patch(
  "/settings",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      phone: z.string().optional(),
      bio: z.string().optional(),
      city: z.string().optional(),
      logo: z.string().optional(),
      upiId: z.string().optional(),
      bankAccount: z.string().optional(),
      idProofUrl: z.string().optional(),
      notifyEmail: z.boolean().optional(),
      notifyWhatsapp: z.boolean().optional(),
      password: z.string().min(6).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid settings" });
      return;
    }
    const d = parsed.data;
    const passwordHash = d.password ? await hashPassword(d.password) : null;
    const rows = await sql`
      UPDATE vendors SET
        name = COALESCE(${d.name ?? null}, name),
        phone = COALESCE(${d.phone ?? null}, phone),
        bio = COALESCE(${d.bio ?? null}, bio),
        city = COALESCE(${d.city ?? null}, city),
        logo = COALESCE(${d.logo ?? null}, logo),
        upi_id = COALESCE(${d.upiId ?? null}, upi_id),
        bank_account = COALESCE(${d.bankAccount ?? null}, bank_account),
        id_proof_url = COALESCE(${d.idProofUrl ?? null}, id_proof_url),
        notify_email = COALESCE(${d.notifyEmail ?? null}, notify_email),
        notify_whatsapp = COALESCE(${d.notifyWhatsapp ?? null}, notify_whatsapp),
        password_hash = COALESCE(${passwordHash}, password_hash)
      WHERE id = ${req.user!.sub}
      RETURNING *
    `;
    res.json({ ok: true, vendor: mapVendor(rows[0]) });
  }),
);

vendorRouter.get(
  "/products",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name FROM products p
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.vendor_id = ${req.user!.sub}
      ORDER BY p.updated_at DESC
    `;
    res.json({ ok: true, products: rows.map(mapProduct) });
  }),
);

vendorRouter.post(
  "/products",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().min(2),
      category: z.string().min(1),
      subcategory: z.string().optional(),
      price: z.number().int().positive(),
      mrp: z.number().int().positive(),
      images: z.array(z.string()).default([]),
      stock: z.number().int().nonnegative().default(0),
      specs: z.record(z.string(), z.string()).optional(),
      description: z.string().optional(),
      tags: z.array(z.string()).optional(),
      deliveryDaysMin: z.number().int().optional(),
      deliveryDaysMax: z.number().int().optional(),
      codAvailable: z.boolean().optional(),
      featured: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid product" });
      return;
    }
    const vendorRows = await sql`SELECT status FROM vendors WHERE id = ${req.user!.sub}`;
    if (vendorRows[0]?.status !== "approved") {
      res.status(403).json({
        ok: false,
        error: "Your vendor account is awaiting admin approval. You can add products once approved.",
      });
      return;
    }
    const d = parsed.data;
    const id = newId("p");
    let slug = slugify(d.title) || id;
    const clash = await sql`SELECT id FROM products WHERE slug = ${slug}`;
    if (clash[0]) slug = `${slug}-${id.slice(-4)}`;

    // Vendor-submitted products always start as draft — an admin must review
    // and publish before they go live on the storefront.
    const rows = await sql`
      INSERT INTO products (
        id, slug, title, vendor_id, category, subcategory, price, mrp, images, stock,
        specs, description, tags, delivery_days_min, delivery_days_max, cod_available,
        featured, status
      ) VALUES (
        ${id}, ${slug}, ${d.title}, ${req.user!.sub}, ${d.category}, ${d.subcategory ?? ""},
        ${d.price}, ${d.mrp}, ${JSON.stringify(d.images)}, ${d.stock},
        ${JSON.stringify(d.specs ?? {})}, ${d.description ?? ""}, ${JSON.stringify(d.tags ?? [])},
        ${d.deliveryDaysMin ?? 2}, ${d.deliveryDaysMax ?? 5}, ${d.codAvailable ?? true},
        ${d.featured ?? false}, 'draft'
      )
      RETURNING *
    `;
    const withName = await sql`
      SELECT p.*, v.name AS vendor_name FROM products p
      JOIN vendors v ON v.id = p.vendor_id WHERE p.id = ${rows[0].id}
    `;
    res.status(201).json({ ok: true, product: mapProduct(withName[0]) });
  }),
);

vendorRouter.patch(
  "/products/:id",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const owned = await sql`
      SELECT id FROM products WHERE id = ${req.params.id} AND vendor_id = ${req.user!.sub}
    `;
    if (!owned[0]) {
      res.status(404).json({ ok: false, error: "Product not found" });
      return;
    }
    const d = req.body as Record<string, unknown>;
    // Vendors may only pause their own listing (draft). They can never
    // self-publish or archive — only an admin can move a product to
    // active/published or archive it.
    const requestedStatus = String(d.status ?? "");
    const vendorAllowedStatus = requestedStatus === "draft" ? requestedStatus : null;
    await sql`
      UPDATE products SET
        title = COALESCE(${(d.title as string) ?? null}, title),
        category = COALESCE(${(d.category as string) ?? null}, category),
        subcategory = COALESCE(${(d.subcategory as string) ?? null}, subcategory),
        price = COALESCE(${d.price != null ? Number(d.price) : null}, price),
        mrp = COALESCE(${d.mrp != null ? Number(d.mrp) : null}, mrp),
        images = COALESCE(${d.images ? JSON.stringify(d.images) : null}::jsonb, images),
        stock = COALESCE(${d.stock != null ? Number(d.stock) : null}, stock),
        specs = COALESCE(${d.specs ? JSON.stringify(d.specs) : null}::jsonb, specs),
        description = COALESCE(${(d.description as string) ?? null}, description),
        tags = COALESCE(${d.tags ? JSON.stringify(d.tags) : null}::jsonb, tags),
        delivery_days_min = COALESCE(${d.deliveryDaysMin != null ? Number(d.deliveryDaysMin) : null}, delivery_days_min),
        delivery_days_max = COALESCE(${d.deliveryDaysMax != null ? Number(d.deliveryDaysMax) : null}, delivery_days_max),
        cod_available = COALESCE(${d.codAvailable != null ? Boolean(d.codAvailable) : null}, cod_available),
        featured = COALESCE(${d.featured != null ? Boolean(d.featured) : null}, featured),
        status = COALESCE(${vendorAllowedStatus}, status),
        updated_at = NOW()
      WHERE id = ${req.params.id}
    `;
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name FROM products p
      JOIN vendors v ON v.id = p.vendor_id WHERE p.id = ${req.params.id}
    `;
    res.json({ ok: true, product: mapProduct(rows[0]) });
  }),
);

vendorRouter.delete(
  "/products/:id",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    // Vendors can only pull their own listing back to draft, not archive it —
    // only an admin can archive a product.
    const result = await sql`
      UPDATE products SET status = 'draft', updated_at = NOW()
      WHERE id = ${req.params.id} AND vendor_id = ${req.user!.sub}
      RETURNING id
    `;
    if (!result[0]) {
      res.status(404).json({ ok: false, error: "Product not found" });
      return;
    }
    res.json({ ok: true });
  }),
);

vendorRouter.get(
  "/orders",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const shipments = await sql`
      SELECT s.*, o.customer_name, o.customer_phone, o.address, o.payment_method, o.created_at AS order_created_at
      FROM order_shipments s
      JOIN orders o ON o.id = s.order_id
      WHERE s.vendor_id = ${req.user!.sub}
      ORDER BY o.created_at DESC
    `;
    const out = [];
    for (const sh of shipments) {
      const items = await sql`SELECT * FROM order_items WHERE shipment_id = ${sh.id}`;
      out.push({
        orderId: sh.order_id,
        shipmentId: sh.id,
        customerName: sh.customer_name,
        customerPhone: sh.customer_phone,
        address: sh.address,
        paymentMethod: sh.payment_method,
        createdAt: sh.order_created_at,
        trackingId: sh.tracking_id,
        courier: sh.courier,
        status: sh.status,
        expectedDelivery: sh.expected_delivery,
        timeline: sh.timeline,
        lines: items.map((it) => ({
          id: it.id,
          productId: it.product_id,
          title: it.title,
          image: it.image,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unit_price),
        })),
      });
    }
    res.json({ ok: true, orders: out });
  }),
);

vendorRouter.post(
  "/orders/:shipmentId/advance",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`
      SELECT * FROM order_shipments
      WHERE id = ${req.params.shipmentId} AND vendor_id = ${req.user!.sub}
    `;
    const sh = rows[0];
    if (!sh) {
      res.status(404).json({ ok: false, error: "Shipment not found" });
      return;
    }
    const next = ORDER_ADVANCE[String(sh.status)];
    if (!next) {
      res.status(400).json({ ok: false, error: "Cannot advance further" });
      return;
    }
    const now = new Date().toISOString();
    let timeline = (sh.timeline as { status: string; label: string; at: string; done: boolean }[]) ??
      buildProductTimeline(now);
    let seen = false;
    timeline = timeline.map((t) => {
      if (t.status === next) {
        seen = true;
        return { ...t, at: now, done: true };
      }
      if (!seen) return { ...t, done: true };
      return t;
    });

    const tracking =
      next === "shipped" && !sh.tracking_id
        ? `LMBTRACK${Date.now().toString().slice(-8)}`
        : sh.tracking_id;
    const courier =
      next === "shipped" && sh.courier === "Pending assign" ? "Rocket Express" : sh.courier;

    await sql`
      UPDATE order_shipments SET
        status = ${next},
        timeline = ${JSON.stringify(timeline)},
        tracking_id = ${tracking},
        courier = ${courier}
      WHERE id = ${sh.id}
    `;
    await sql`
      UPDATE orders SET status_label = ${statusLabel(next)} WHERE id = ${sh.order_id}
    `;

    const order = await loadOrder(String(sh.order_id));
    res.json({ ok: true, status: next, order });
  }),
);

vendorRouter.patch(
  "/orders/:shipmentId/tracking",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const schema = z.object({
      trackingId: z.string().optional(),
      courier: z.string().optional(),
      note: z.string().optional(),
      expectedDelivery: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid tracking update" });
      return;
    }
    const d = parsed.data;
    const rows = await sql`
      UPDATE order_shipments SET
        tracking_id = COALESCE(${d.trackingId ?? null}, tracking_id),
        courier = COALESCE(${d.courier ?? null}, courier),
        note = COALESCE(${d.note ?? null}, note),
        expected_delivery = COALESCE(${d.expectedDelivery ?? null}, expected_delivery)
      WHERE id = ${req.params.shipmentId} AND vendor_id = ${req.user!.sub}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Shipment not found" });
      return;
    }
    res.json({ ok: true, shipment: rows[0] });
  }),
);

vendorRouter.get(
  "/returns",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`
      SELECT * FROM returns WHERE vendor_id = ${req.user!.sub} ORDER BY created_at DESC
    `;
    res.json({
      ok: true,
      returns: rows.map((r) => ({
        id: r.id,
        orderId: r.order_id,
        productTitle: r.product_title,
        customerName: r.customer_name,
        reason: r.reason,
        amount: Number(r.amount),
        status: r.status,
        createdAt: r.created_at,
      })),
    });
  }),
);

vendorRouter.patch(
  "/returns/:id",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const status = String(req.body.status ?? "");
    if (!["open", "approved", "rejected", "refunded"].includes(status)) {
      res.status(400).json({ ok: false, error: "Invalid status" });
      return;
    }
    const rows = await sql`
      UPDATE returns SET status = ${status}
      WHERE id = ${req.params.id} AND vendor_id = ${req.user!.sub}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Return not found" });
      return;
    }
    res.json({ ok: true, return: rows[0] });
  }),
);

vendorRouter.get(
  "/payouts",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`
      SELECT * FROM payouts WHERE vendor_id = ${req.user!.sub} ORDER BY scheduled_for DESC
    `;
    res.json({
      ok: true,
      payouts: rows.map((p) => ({
        id: p.id,
        periodLabel: p.period_label,
        amount: Number(p.amount),
        ordersCount: Number(p.orders_count),
        status: p.status,
        scheduledFor: p.scheduled_for,
        createdAt: p.created_at,
      })),
    });
  }),
);

/** MOCK services toggle for vendor portal */
vendorRouter.get(
  "/services",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const vid = req.user!.sub;
    const flags = vendorServiceFlags.get(vid) ?? {};
    const services = MOCK_SERVICES.filter((s) => s.vendorId === vid).map((s) => ({
      ...s,
      enabled: flags[s.id] !== false,
    }));
    res.json({ ok: true, mock: true, services });
  }),
);

vendorRouter.patch(
  "/services/:id/toggle",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const vid = req.user!.sub;
    const serviceId = param(req, "id");
    const service = MOCK_SERVICES.find((s) => s.id === serviceId && s.vendorId === vid);
    if (!service) {
      const any = MOCK_SERVICES.find((s) => s.id === serviceId);
      if (!any) {
        res.status(404).json({ ok: false, error: "Service not found", mock: true });
        return;
      }
    }
    const flags = vendorServiceFlags.get(vid) ?? {};
    const current = flags[serviceId] !== false;
    flags[serviceId] = !current;
    vendorServiceFlags.set(vid, flags);
    res.json({ ok: true, mock: true, id: serviceId, enabled: flags[serviceId] });
  }),
);

vendorRouter.get(
  "/bookings",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    res.json({
      ok: true,
      bookings: await listBookings({ vendorId: req.user!.sub }),
    });
  }),
);

vendorRouter.post(
  "/bookings/:id/advance",
  vendorOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    const booking = await advanceBooking(param(req, "id"), { vendorId: req.user!.sub });
    if (!booking) {
      res.status(404).json({ ok: false, error: "Booking not found" });
      return;
    }
    res.json({ ok: true, booking });
  }),
);
