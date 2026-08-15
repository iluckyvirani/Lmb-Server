import { Router } from "express";
import { z } from "zod";
import { sql } from "../../db/pool";
import {
  ORDER_ADVANCE,
  buildProductTimeline,
  hashPassword,
  statusLabel,
} from "../../lib/auth";
import { mapCategory, mapProduct, mapUser, mapVendor } from "../../lib/mappers";
import { newId, slugify } from "../../lib/ids";
import { param } from "../../lib/params";
import { asyncHandler, requireAuth, type AuthedRequest } from "../../middleware/auth";
import {
  MOCK_SERVICES,
  SERVICE_CATEGORIES,
  mockBookings,
} from "../../data/mockServices";
import { advanceMockBooking, assignMockBooking, listMockBookings } from "../servicesMock";
import { loadOrder } from "../checkout";
import { adminAuthRouter, mapAdmin } from "./auth";
import {
  servicePartnersAdminRouter,
} from "../servicePartners";

export const adminRouter = Router();

adminRouter.use("/auth", adminAuthRouter);
adminRouter.use("/service-partners", servicePartnersAdminRouter);
const adminOnly = requireAuth("admin");

adminRouter.get(
  "/dashboard",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const [orders, revenue, vendors, products, users, openReturns] = await Promise.all([
      sql`SELECT COUNT(*)::int AS c FROM orders`,
      sql`SELECT COALESCE(SUM(total), 0)::int AS t FROM orders`,
      sql`SELECT COUNT(*)::int AS c FROM vendors WHERE status = 'approved'`,
      sql`SELECT COUNT(*)::int AS c FROM products WHERE status IN ('active','published')`,
      sql`SELECT COUNT(*)::int AS c FROM users`,
      sql`SELECT COUNT(*)::int AS c FROM returns WHERE status = 'open'`,
    ]);
    res.json({
      ok: true,
      dashboard: {
        orders: Number(orders[0]?.c ?? 0),
        gmv: Number(revenue[0]?.t ?? 0),
        vendors: Number(vendors[0]?.c ?? 0),
        products: Number(products[0]?.c ?? 0),
        customers: Number(users[0]?.c ?? 0),
        openReturns: Number(openReturns[0]?.c ?? 0),
        mockBookings: mockBookings.length,
        mockServices: MOCK_SERVICES.length,
      },
    });
  }),
);

/* ---------- Catalog ---------- */
adminRouter.get(
  "/products",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = String(req.query.status ?? "");
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name FROM products p
      JOIN vendors v ON v.id = p.vendor_id
      WHERE (${status} = '' OR p.status = ${status})
      ORDER BY p.updated_at DESC
    `;
    res.json({ ok: true, products: rows.map(mapProduct) });
  }),
);

adminRouter.post(
  "/products",
  adminOnly,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      title: z.string().min(2),
      vendorId: z.string(),
      category: z.string(),
      subcategory: z.string().optional(),
      price: z.number().int().positive(),
      mrp: z.number().int().positive(),
      images: z.array(z.string()).default([]),
      stock: z.number().int().nonnegative().default(0),
      description: z.string().optional(),
      tags: z.array(z.string()).optional(),
      specs: z.record(z.string(), z.string()).optional(),
      deliveryDaysMin: z.number().int().optional(),
      deliveryDaysMax: z.number().int().optional(),
      codAvailable: z.boolean().optional(),
      rating: z.number().optional(),
      status: z.enum(["active", "draft", "archived", "published"]).optional(),
      featured: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid product" });
      return;
    }
    const d = parsed.data;
    const id = newId("p");
    let slug = slugify(d.title) || id;
    const clash = await sql`SELECT id FROM products WHERE slug = ${slug}`;
    if (clash[0]) slug = `${slug}-${id.slice(-4)}`;

    await sql`
      INSERT INTO products (
        id, slug, title, vendor_id, category, subcategory, price, mrp, images, stock,
        description, tags, specs, delivery_days_min, delivery_days_max, cod_available,
        rating, status, featured
      ) VALUES (
        ${id}, ${slug}, ${d.title}, ${d.vendorId}, ${d.category}, ${d.subcategory ?? ""},
        ${d.price}, ${d.mrp}, ${JSON.stringify(d.images)}, ${d.stock},
        ${d.description ?? ""}, ${JSON.stringify(d.tags ?? [])}, ${JSON.stringify(d.specs ?? {})},
        ${d.deliveryDaysMin ?? 2}, ${d.deliveryDaysMax ?? 5}, ${d.codAvailable ?? true},
        ${d.rating ?? 4.5}, ${d.status ?? "active"}, ${d.featured ?? false}
      )
    `;
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name FROM products p
      JOIN vendors v ON v.id = p.vendor_id WHERE p.id = ${id}
    `;
    res.status(201).json({ ok: true, product: mapProduct(rows[0]) });
  }),
);

adminRouter.patch(
  "/products/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const rows = await sql`
      UPDATE products SET
        title = COALESCE(${(d.title as string) ?? null}, title),
        vendor_id = COALESCE(${(d.vendorId as string) ?? null}, vendor_id),
        category = COALESCE(${(d.category as string) ?? null}, category),
        subcategory = COALESCE(${(d.subcategory as string) ?? null}, subcategory),
        price = COALESCE(${d.price != null ? Number(d.price) : null}, price),
        mrp = COALESCE(${d.mrp != null ? Number(d.mrp) : null}, mrp),
        images = COALESCE(${d.images ? JSON.stringify(d.images) : null}::jsonb, images),
        stock = COALESCE(${d.stock != null ? Number(d.stock) : null}, stock),
        description = COALESCE(${(d.description as string) ?? null}, description),
        tags = COALESCE(${d.tags ? JSON.stringify(d.tags) : null}::jsonb, tags),
        specs = COALESCE(${d.specs ? JSON.stringify(d.specs) : null}::jsonb, specs),
        delivery_days_min = COALESCE(${d.deliveryDaysMin != null ? Number(d.deliveryDaysMin) : null}, delivery_days_min),
        delivery_days_max = COALESCE(${d.deliveryDaysMax != null ? Number(d.deliveryDaysMax) : null}, delivery_days_max),
        cod_available = COALESCE(${d.codAvailable != null ? Boolean(d.codAvailable) : null}, cod_available),
        rating = COALESCE(${d.rating != null ? Number(d.rating) : null}, rating),
        status = COALESCE(${(d.status as string) ?? null}, status),
        featured = COALESCE(${d.featured != null ? Boolean(d.featured) : null}, featured),
        updated_at = NOW()
      WHERE id = ${req.params.id}
      RETURNING id
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    const full = await sql`
      SELECT p.*, v.name AS vendor_name FROM products p
      JOIN vendors v ON v.id = p.vendor_id WHERE p.id = ${req.params.id}
    `;
    res.json({ ok: true, product: mapProduct(full[0]) });
  }),
);

adminRouter.get(
  "/categories",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM categories ORDER BY sort_order`;
    res.json({ ok: true, categories: rows.map(mapCategory) });
  }),
);

adminRouter.post(
  "/categories",
  adminOnly,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      slug: z.string().min(2),
      label: z.string().min(2),
      description: z.string().optional(),
      image: z.string().optional(),
      subcategories: z.array(z.object({ slug: z.string(), label: z.string() })).optional(),
      visible: z.boolean().optional(),
      sortOrder: z.number().int().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid category" });
      return;
    }
    const d = parsed.data;
    const rows = await sql`
      INSERT INTO categories (slug, label, description, image, subcategories, visible, sort_order)
      VALUES (
        ${d.slug}, ${d.label}, ${d.description ?? ""}, ${d.image ?? ""},
        ${JSON.stringify(d.subcategories ?? [])}, ${d.visible ?? true}, ${d.sortOrder ?? 0}
      )
      ON CONFLICT (slug) DO UPDATE SET
        label = EXCLUDED.label,
        description = EXCLUDED.description,
        image = EXCLUDED.image,
        subcategories = EXCLUDED.subcategories,
        visible = EXCLUDED.visible,
        sort_order = EXCLUDED.sort_order
      RETURNING *
    `;
    res.json({ ok: true, category: mapCategory(rows[0]) });
  }),
);

adminRouter.patch(
  "/categories/:slug",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const rows = await sql`
      UPDATE categories SET
        label = COALESCE(${(d.label as string) ?? null}, label),
        description = COALESCE(${(d.description as string) ?? null}, description),
        image = COALESCE(${(d.image as string) ?? null}, image),
        subcategories = COALESCE(${d.subcategories ? JSON.stringify(d.subcategories) : null}::jsonb, subcategories),
        visible = COALESCE(${d.visible != null ? Boolean(d.visible) : null}, visible),
        sort_order = COALESCE(${d.sortOrder != null ? Number(d.sortOrder) : null}, sort_order)
      WHERE slug = ${req.params.slug}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, category: mapCategory(rows[0]) });
  }),
);

/* ---------- People ---------- */
adminRouter.get(
  "/users",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM users ORDER BY created_at DESC`;
    const counts = await sql`
      SELECT user_id, COUNT(*)::int AS c FROM orders
      WHERE user_id IS NOT NULL
      GROUP BY user_id
    `;
    const countMap = new Map(
      counts.map((r) => [String(r.user_id), Number(r.c)]),
    );
    res.json({
      ok: true,
      users: rows.map((r) => ({
        ...mapUser(r),
        ordersCount: countMap.get(String(r.id)) ?? 0,
        bookingsCount: mockBookings.filter(
          (b) =>
            b.customerPhone.replace(/\D/g, "").slice(-10) ===
            String(r.phone).replace(/\D/g, "").slice(-10),
        ).length,
      })),
    });
  }),
);

adminRouter.get(
  "/users/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = param(req, "id");
    const userRows = await sql`SELECT * FROM users WHERE id = ${id}`;
    if (!userRows[0]) {
      res.status(404).json({ ok: false, error: "User not found" });
      return;
    }
    const user = mapUser(userRows[0]);
    const phoneDigits = String(user.phone ?? "")
      .replace(/\D/g, "")
      .slice(-10);

    const orderRows = await sql`
      SELECT o.*,
        (SELECT json_agg(json_build_object(
          'id', s.id,
          'vendorName', s.vendor_name,
          'status', s.status,
          'trackingId', s.tracking_id,
          'courier', s.courier
        )) FROM order_shipments s WHERE s.order_id = o.id) AS shipments
      FROM orders o
      WHERE o.user_id = ${id}
      ORDER BY o.created_at DESC
      LIMIT 50
    `;

    let orders = orderRows.map((o) => {
      const address = (o.address ?? {}) as Record<string, string>;
      const shipments = (o.shipments as Record<string, unknown>[] | null) ?? [];
      return {
        id: o.id,
        createdAt: o.created_at,
        customerName: o.customer_name,
        customerPhone: o.customer_phone,
        paymentMethod: o.payment_method,
        subtotal: Number(o.subtotal),
        shipping: Number(o.shipping),
        total: Number(o.total),
        statusLabel: o.status_label,
        address,
        shipments,
      };
    });

    // Also match guest/legacy orders by phone when user_id is missing
    if (phoneDigits) {
      const byPhone = await sql`
        SELECT o.*,
          (SELECT json_agg(json_build_object(
            'id', s.id,
            'vendorName', s.vendor_name,
            'status', s.status,
            'trackingId', s.tracking_id,
            'courier', s.courier
          )) FROM order_shipments s WHERE s.order_id = o.id) AS shipments
        FROM orders o
        WHERE o.user_id IS NULL
          AND right(regexp_replace(o.customer_phone, '\\D', '', 'g'), 10) = ${phoneDigits}
        ORDER BY o.created_at DESC
        LIMIT 50
      `;
      const seen = new Set(orders.map((o) => o.id));
      for (const o of byPhone) {
        if (seen.has(o.id as string)) continue;
        const address = (o.address ?? {}) as Record<string, string>;
        orders.push({
          id: o.id as string,
          createdAt: o.created_at as string,
          customerName: o.customer_name as string,
          customerPhone: o.customer_phone as string,
          paymentMethod: o.payment_method as string,
          subtotal: Number(o.subtotal),
          shipping: Number(o.shipping),
          total: Number(o.total),
          statusLabel: o.status_label as string,
          address,
          shipments: (o.shipments as Record<string, unknown>[] | null) ?? [],
        });
      }
    }

    const profileAddress = user.address as Record<string, string> | null;
    const addressMap = new Map<string, Record<string, string>>();
    if (profileAddress && (profileAddress.addressLine1 || profileAddress.line1)) {
      const key = [
        profileAddress.addressLine1 ?? profileAddress.line1,
        profileAddress.city,
        profileAddress.pincode,
      ].join("|");
      addressMap.set(key, {
        label: "Profile",
        fullName: profileAddress.fullName ?? user.name ?? "",
        phone: profileAddress.phone ?? user.phone ?? "",
        addressLine1: profileAddress.addressLine1 ?? profileAddress.line1 ?? "",
        addressLine2: profileAddress.addressLine2 ?? "",
        city: profileAddress.city ?? "",
        state: profileAddress.state ?? "",
        pincode: profileAddress.pincode ?? "",
        source: "profile",
      });
    }
    for (const o of orders) {
      const a = o.address;
      if (!a?.addressLine1 && !a?.city) continue;
      const key = [a.addressLine1, a.city, a.pincode].join("|");
      if (addressMap.has(key)) continue;
      addressMap.set(key, {
        label: `Order ${o.id}`,
        fullName: a.fullName ?? o.customerName,
        phone: a.phone ?? o.customerPhone,
        addressLine1: a.addressLine1 ?? "",
        addressLine2: a.addressLine2 ?? "",
        city: a.city ?? "",
        state: a.state ?? "",
        pincode: a.pincode ?? "",
        source: "order",
      });
    }

    const wishRows = await sql`
      SELECT w.created_at, p.id, p.title, p.slug, p.price, p.mrp, p.images, p.stock
      FROM wishlists w
      JOIN products p ON p.id = w.product_id
      WHERE w.user_id = ${id}
      ORDER BY w.created_at DESC
    `;
    const wishlist = wishRows.map((r) => ({
      productId: r.id,
      title: r.title,
      slug: r.slug,
      price: Number(r.price),
      mrp: Number(r.mrp),
      image: Array.isArray(r.images) ? String((r.images as string[])[0] ?? "") : "",
      stock: Number(r.stock),
      addedAt: r.created_at,
    }));

    const orderIds = new Set(orders.map((o) => String(o.id)));
    const payRows = await sql`
      SELECT * FROM payments ORDER BY created_at DESC LIMIT 200
    `;
    let payments: Record<string, unknown>[] = payRows
      .filter((p) => {
        if (p.ref_type === "order" && orderIds.has(String(p.ref_id))) return true;
        const cname = String(p.customer_name ?? "").toLowerCase();
        const uname = String(user.name ?? "").toLowerCase();
        if (uname && cname === uname) return true;
        return false;
      })
      .map((p) => ({
        id: p.id,
        refType: p.ref_type,
        refId: p.ref_id,
        method: p.method,
        amount: Number(p.amount),
        status: p.status,
        gatewayRef: p.gateway_ref,
        note: p.note,
        createdAt: p.created_at,
      }));

    if (!payments.some((p) => p.refType === "order") && orders.length) {
      const derived = orders.map((o) => ({
        id: `PAY-${String(o.id).replace(/^LMB-/, "")}`,
        refType: "order",
        refId: o.id,
        method: o.paymentMethod,
        amount: o.total,
        status:
          String(o.paymentMethod).toLowerCase() === "cod" ? "pending" : "paid",
        gatewayRef: null,
        note: null,
        createdAt: o.createdAt,
      }));
      payments = [...derived, ...payments];
    }

    const serviceEnquiries = mockBookings
      .filter(
        (b) =>
          b.customerPhone.replace(/\D/g, "").slice(-10) === phoneDigits ||
          (user.name &&
            b.customerName.toLowerCase() === String(user.name).toLowerCase()),
      )
      .map((b) => ({
        id: b.id,
        serviceTitle: b.serviceTitle,
        serviceCategory: b.serviceCategory,
        preferredDate: b.preferredDate,
        amount: b.amount,
        status: b.status,
        statusLabel: b.statusLabel,
        note: b.note,
        assignedName: b.assignedName,
        createdAt: b.createdAt,
        address: b.address,
      }));

    // Booking payments overlay
    for (const b of serviceEnquiries) {
      payments.push({
        id: `PAY-${b.id}`,
        refType: "booking",
        refId: b.id,
        method: "upi",
        amount: b.amount,
        status: "paid",
        gatewayRef: null,
        note: "Service enquiry",
        createdAt: b.createdAt,
      });
    }

    res.json({
      ok: true,
      user: {
        ...user,
        ordersCount: orders.length,
        bookingsCount: serviceEnquiries.length,
      },
      orders,
      addresses: [...addressMap.values()],
      wishlist,
      payments,
      serviceEnquiries,
    });
  }),
);

adminRouter.patch(
  "/users/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = String(req.body.status ?? "");
    if (!["active", "blocked"].includes(status)) {
      res.status(400).json({ ok: false, error: "Invalid status" });
      return;
    }
    const rows = await sql`
      UPDATE users SET status = ${status} WHERE id = ${param(req, "id")} RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, user: mapUser(rows[0]) });
  }),
);

adminRouter.get(
  "/vendors",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = String(req.query.status ?? "");
    const rows = await sql`
      SELECT * FROM vendors
      WHERE (${status} = '' OR status = ${status})
      ORDER BY created_at DESC
    `;
    res.json({ ok: true, vendors: rows.map((r) => mapVendor(r)) });
  }),
);

adminRouter.get(
  "/vendors/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = param(req, "id");
    const vendorRows = await sql`SELECT * FROM vendors WHERE id = ${id}`;
    if (!vendorRows[0]) {
      res.status(404).json({ ok: false, error: "Vendor not found" });
      return;
    }
    const vendor = mapVendor(vendorRows[0]);

    const productRows = await sql`
      SELECT id, title, slug, price, stock, status, images, category
      FROM products WHERE vendor_id = ${id}
      ORDER BY updated_at DESC LIMIT 100
    `;
    const products = productRows.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      price: Number(p.price),
      stock: Number(p.stock),
      status: p.status,
      category: p.category,
      image: Array.isArray(p.images)
        ? String((p.images as string[])[0] ?? "")
        : "",
    }));

    const shipRows = await sql`
      SELECT s.*, o.customer_name, o.customer_phone, o.created_at AS order_created_at,
             o.payment_method, o.total AS order_total,
             (SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0)::int
                FROM order_items oi WHERE oi.shipment_id = s.id) AS shipment_total
      FROM order_shipments s
      JOIN orders o ON o.id = s.order_id
      WHERE s.vendor_id = ${id}
      ORDER BY o.created_at DESC
      LIMIT 100
    `;
    const orders = shipRows.map((s) => ({
      shipmentId: s.id,
      orderId: s.order_id,
      createdAt: s.order_created_at,
      customerName: s.customer_name,
      customerPhone: s.customer_phone,
      status: s.status,
      trackingId: s.tracking_id,
      courier: s.courier,
      paymentMethod: s.payment_method,
      amount: Number(s.shipment_total ?? 0),
      orderTotal: Number(s.order_total ?? 0),
    }));

    const returnRows = await sql`
      SELECT * FROM returns WHERE vendor_id = ${id} ORDER BY created_at DESC LIMIT 100
    `;
    const returns = returnRows.map((r) => ({
      id: r.id,
      orderId: r.order_id,
      productTitle: r.product_title,
      customerName: r.customer_name,
      reason: r.reason,
      amount: Number(r.amount),
      status: r.status,
      createdAt: r.created_at,
    }));

    const payoutRows = await sql`
      SELECT * FROM payouts WHERE vendor_id = ${id} ORDER BY scheduled_for DESC LIMIT 50
    `;
    const payouts = payoutRows.map((p) => ({
      id: p.id,
      periodLabel: p.period_label,
      amount: Number(p.amount),
      ordersCount: Number(p.orders_count),
      status: p.status,
      scheduledFor: p.scheduled_for,
    }));

    const settingsRows = await sql`SELECT data FROM store_settings WHERE id = 1`;
    const settingsData = (settingsRows[0]?.data ?? {}) as Record<string, unknown>;
    const commissionPercent = Number(
      settingsData.productCommissionPercent ?? 10,
    );

    const documents = [
      {
        type: "id_proof",
        label: "ID proof",
        url: String(vendor.idProofUrl ?? ""),
        required: true,
      },
    ];

    res.json({
      ok: true,
      vendor: { ...vendor, productCount: products.length },
      products,
      orders,
      returns,
      payouts,
      documents,
      commissionPercent,
    });
  }),
);

adminRouter.patch(
  "/vendors/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      status: z
        .enum(["pending", "approved", "rejected", "suspended"])
        .optional(),
      verified: z.boolean().optional(),
      name: z.string().optional(),
      idProofUrl: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid body" });
      return;
    }
    const d = parsed.data;
    const rows = await sql`
      UPDATE vendors SET
        status = COALESCE(${d.status ?? null}, status),
        verified = COALESCE(${d.verified ?? null}, verified),
        name = COALESCE(${d.name ?? null}, name),
        id_proof_url = COALESCE(${d.idProofUrl ?? null}, id_proof_url)
      WHERE id = ${param(req, "id")}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, vendor: mapVendor(rows[0]) });
  }),
);

/* ---------- Orders ---------- */
adminRouter.get(
  "/orders",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT id FROM orders ORDER BY created_at DESC LIMIT 200`;
    const orders = [];
    for (const r of rows) {
      const o = await loadOrder(String(r.id));
      if (o) orders.push(o);
    }
    res.json({ ok: true, orders });
  }),
);

adminRouter.get(
  "/orders/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const order = await loadOrder(param(req, "id"));
    if (!order) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, order });
  }),
);

adminRouter.post(
  "/orders/:shipmentId/advance",
  adminOnly,
  asyncHandler(async (req, res) => {
    const rows = await sql`SELECT * FROM order_shipments WHERE id = ${req.params.shipmentId}`;
    const sh = rows[0];
    if (!sh) {
      res.status(404).json({ ok: false, error: "Shipment not found" });
      return;
    }
    const next = ORDER_ADVANCE[String(sh.status)];
    if (!next) {
      res.status(400).json({ ok: false, error: "Cannot advance" });
      return;
    }
    const now = new Date().toISOString();
    let timeline =
      (sh.timeline as { status: string; label: string; at: string; done: boolean }[]) ??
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
    await sql`
      UPDATE order_shipments SET status = ${next}, timeline = ${JSON.stringify(timeline)}
      WHERE id = ${sh.id}
    `;
    await sql`UPDATE orders SET status_label = ${statusLabel(next)} WHERE id = ${sh.order_id}`;
    res.json({ ok: true, order: await loadOrder(String(sh.order_id)) });
  }),
);

/* ---------- Payments / payouts / returns ---------- */
adminRouter.get(
  "/payments",
  adminOnly,
  asyncHandler(async (req, res) => {
    const refType = String(req.query.refType ?? "");
    const rows = await sql`
      SELECT * FROM payments
      WHERE (${refType} = '' OR ref_type = ${refType})
      ORDER BY created_at DESC
      LIMIT 200
    `;
    let payments = rows.map((p) => ({
      id: p.id,
      refType: p.ref_type,
      refId: p.ref_id,
      customerName: p.customer_name,
      vendorName: p.vendor_name,
      method: p.method,
      amount: Number(p.amount),
      status: p.status,
      gatewayRef: p.gateway_ref,
      note: p.note,
      createdAt: p.created_at,
    }));

    // Derive ledger rows from orders when payments table is empty
    if (payments.length === 0 && (!refType || refType === "order")) {
      const orders = await sql`
        SELECT o.id, o.created_at, o.payment_method, o.customer_name, o.total,
               (SELECT s.vendor_name FROM order_shipments s
                 WHERE s.order_id = o.id LIMIT 1) AS vendor_name
        FROM orders o
        ORDER BY o.created_at DESC
        LIMIT 100
      `;
      payments = orders.map((o) => {
        const method = String(o.payment_method ?? "upi").toLowerCase();
        const isCod = method === "cod";
        return {
          id: `PAY-${String(o.id).replace(/^LMB-/, "")}`,
          refType: "order",
          refId: o.id,
          customerName: String(o.customer_name ?? "Customer"),
          vendorName: String(o.vendor_name ?? "LMB"),
          method,
          amount: Number(o.total ?? 0),
          status: isCod ? "pending" : "paid",
          gatewayRef: isCod ? null : `GW-${o.id}`,
          note: isCod ? "Collect on delivery" : null,
          createdAt: o.created_at,
        };
      });
    }

    const bookingPays =
      !refType || refType === "booking"
        ? mockBookings.map((b) => ({
            id: `PAY-${b.id}`,
            refType: "booking",
            refId: b.id,
            customerName: b.customerName,
            vendorName: b.vendorName,
            method: b.paymentMethod,
            amount: b.amount,
            status: b.paymentMethod === "cod" ? "pending" : "paid",
            gatewayRef: null,
            note: null,
            createdAt: b.createdAt,
          }))
        : [];

    res.json({
      ok: true,
      payments: [...bookingPays, ...payments],
    });
  }),
);

adminRouter.get(
  "/payouts",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name FROM payouts p
      JOIN vendors v ON v.id = p.vendor_id
      ORDER BY p.scheduled_for DESC
    `;
    res.json({
      ok: true,
      payouts: rows.map((p) => ({
        id: p.id,
        vendorId: p.vendor_id,
        vendorName: p.vendor_name,
        periodLabel: p.period_label,
        amount: Number(p.amount),
        ordersCount: Number(p.orders_count),
        status: p.status,
        scheduledFor: p.scheduled_for,
      })),
    });
  }),
);

adminRouter.patch(
  "/payouts/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = String(req.body.status ?? "");
    if (!["scheduled", "processing", "paid", "failed"].includes(status)) {
      res.status(400).json({ ok: false, error: "Invalid status" });
      return;
    }
    const rows = await sql`
      UPDATE payouts SET status = ${status} WHERE id = ${req.params.id} RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, payout: rows[0] });
  }),
);

adminRouter.get(
  "/returns",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM returns ORDER BY created_at DESC`;
    res.json({ ok: true, returns: rows });
  }),
);

adminRouter.patch(
  "/returns/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = String(req.body.status ?? "");
    const rows = await sql`
      UPDATE returns SET status = ${status} WHERE id = ${req.params.id} RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, return: rows[0] });
  }),
);

/* ---------- Shipping ---------- */
adminRouter.get(
  "/shipping/couriers",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM couriers ORDER BY name`;
    res.json({ ok: true, couriers: rows });
  }),
);

adminRouter.post(
  "/shipping/couriers",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = String(d.id ?? newId("c"));
    const rows = await sql`
      INSERT INTO couriers (id, name, code, kind, active, tracking_prefix, avg_eta_days, support_phone)
      VALUES (
        ${id}, ${String(d.name)}, ${String(d.code)}, ${String(d.kind ?? "express")},
        ${d.active !== false}, ${String(d.trackingPrefix ?? "")},
        ${Number(d.avgEtaDays ?? 3)}, ${String(d.supportPhone ?? "")}
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name, code = EXCLUDED.code, kind = EXCLUDED.kind,
        active = EXCLUDED.active, tracking_prefix = EXCLUDED.tracking_prefix,
        avg_eta_days = EXCLUDED.avg_eta_days, support_phone = EXCLUDED.support_phone
      RETURNING *
    `;
    res.json({ ok: true, courier: rows[0] });
  }),
);

adminRouter.get(
  "/shipping/zones",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const zones = await sql`SELECT * FROM shipping_zones ORDER BY name`;
    const rates = await sql`SELECT * FROM shipping_rates ORDER BY zone_name, weight_kg_max`;
    res.json({ ok: true, zones, rates });
  }),
);

adminRouter.post(
  "/shipping/zones",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = String(d.id ?? newId("z"));
    const rows = await sql`
      INSERT INTO shipping_zones (id, name, pincode_prefixes, eta_min_days, eta_max_days, base_rate, free_above)
      VALUES (
        ${id}, ${String(d.name)}, ${JSON.stringify(d.pincodePrefixes ?? [])},
        ${Number(d.etaMinDays ?? 2)}, ${Number(d.etaMaxDays ?? 5)},
        ${Number(d.baseRate ?? 0)}, ${Number(d.freeAbove ?? 4999)}
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name, pincode_prefixes = EXCLUDED.pincode_prefixes,
        eta_min_days = EXCLUDED.eta_min_days, eta_max_days = EXCLUDED.eta_max_days,
        base_rate = EXCLUDED.base_rate, free_above = EXCLUDED.free_above
      RETURNING *
    `;
    res.json({ ok: true, zone: rows[0] });
  }),
);

adminRouter.post(
  "/shipping/rates",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = String(d.id ?? newId("r"));
    const rows = await sql`
      INSERT INTO shipping_rates (id, zone_id, zone_name, weight_kg_max, rate, rocket_surcharge)
      VALUES (
        ${id}, ${String(d.zoneId)}, ${String(d.zoneName)},
        ${Number(d.weightKgMax ?? 1)}, ${Number(d.rate ?? 0)}, ${Number(d.rocketSurcharge ?? 0)}
      )
      ON CONFLICT (id) DO UPDATE SET
        zone_id = EXCLUDED.zone_id, zone_name = EXCLUDED.zone_name,
        weight_kg_max = EXCLUDED.weight_kg_max, rate = EXCLUDED.rate,
        rocket_surcharge = EXCLUDED.rocket_surcharge
      RETURNING *
    `;
    res.json({ ok: true, rate: rows[0] });
  }),
);

/* ---------- Growth ---------- */
adminRouter.get(
  "/coupons",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM coupons ORDER BY starts_at DESC`;
    res.json({ ok: true, coupons: rows });
  }),
);

adminRouter.post(
  "/coupons",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = String(d.id ?? newId("cp"));
    const rows = await sql`
      INSERT INTO coupons (
        id, code, type, value, min_cart, max_discount, starts_at, expires_at,
        usage_limit, used_count, status, note
      ) VALUES (
        ${id}, ${String(d.code).toUpperCase()}, ${String(d.type)}, ${Number(d.value)},
        ${Number(d.minCart ?? 0)}, ${d.maxDiscount != null ? Number(d.maxDiscount) : null},
        ${String(d.startsAt)}, ${String(d.expiresAt)},
        ${Number(d.usageLimit ?? 100)}, ${Number(d.usedCount ?? 0)},
        ${String(d.status ?? "active")}, ${(d.note as string) ?? null}
      )
      ON CONFLICT (id) DO UPDATE SET
        code = EXCLUDED.code, type = EXCLUDED.type, value = EXCLUDED.value,
        min_cart = EXCLUDED.min_cart, max_discount = EXCLUDED.max_discount,
        starts_at = EXCLUDED.starts_at, expires_at = EXCLUDED.expires_at,
        usage_limit = EXCLUDED.usage_limit, status = EXCLUDED.status, note = EXCLUDED.note
      RETURNING *
    `;
    res.json({ ok: true, coupon: rows[0] });
  }),
);

adminRouter.get(
  "/banners",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM banners ORDER BY sort_order`;
    res.json({ ok: true, banners: rows });
  }),
);

adminRouter.post(
  "/banners",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = String(d.id ?? newId("bn"));
    const rows = await sql`
      INSERT INTO banners (
        id, placement, sort_order, eyebrow, title, subtitle, href, image, status, publish_at, unpublish_at
      ) VALUES (
        ${id}, ${String(d.placement ?? "home")}, ${Number(d.sortOrder ?? 1)},
        ${String(d.eyebrow ?? "")}, ${String(d.title)}, ${String(d.subtitle ?? "")},
        ${String(d.href ?? "/shop")}, ${String(d.image ?? "")},
        ${String(d.status ?? "live")}, ${String(d.publishAt ?? new Date().toISOString().slice(0, 10))},
        ${(d.unpublishAt as string) ?? null}
      )
      ON CONFLICT (id) DO UPDATE SET
        placement = EXCLUDED.placement, sort_order = EXCLUDED.sort_order,
        eyebrow = EXCLUDED.eyebrow, title = EXCLUDED.title, subtitle = EXCLUDED.subtitle,
        href = EXCLUDED.href, image = EXCLUDED.image, status = EXCLUDED.status,
        publish_at = EXCLUDED.publish_at, unpublish_at = EXCLUDED.unpublish_at
      RETURNING *
    `;
    res.json({ ok: true, banner: rows[0] });
  }),
);

adminRouter.get(
  "/reviews",
  adminOnly,
  asyncHandler(async (req, res) => {
    const targetType = String(req.query.targetType ?? "");
    const rows = await sql`
      SELECT * FROM reviews
      WHERE (${targetType} = '' OR target_type = ${targetType})
      ORDER BY created_at DESC
    `;
    // Mock service reviews stub
    const mockServiceReviews =
      !targetType || targetType === "service"
        ? MOCK_SERVICES.slice(0, 3).map((s, i) => ({
            id: `rv-mock-${i}`,
            target_type: "service",
            target_id: s.id,
            target_title: s.title,
            customer_name: "Demo Guest",
            rating: Math.round(s.rating),
            title: "Great event",
            body: "Mock review — services not persisted yet.",
            status: "approved",
            mock: true,
          }))
        : [];
    res.json({ ok: true, reviews: [...mockServiceReviews, ...rows] });
  }),
);

adminRouter.patch(
  "/reviews/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const reviewId = param(req, "id");
    if (reviewId.startsWith("rv-mock-")) {
      res.json({ ok: true, mock: true, id: reviewId, status: req.body.status });
      return;
    }
    const d = req.body as Record<string, unknown>;
    const rows = await sql`
      UPDATE reviews SET
        status = COALESCE(${(d.status as string) ?? null}, status),
        vendor_reply = COALESCE(${(d.vendorReply as string) ?? null}, vendor_reply),
        flagged = COALESCE(${d.flagged != null ? Boolean(d.flagged) : null}, flagged)
      WHERE id = ${reviewId}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, review: rows[0] });
  }),
);

/* ---------- Platform ---------- */
adminRouter.get(
  "/support",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM support_tickets ORDER BY updated_at DESC`;
    res.json({ ok: true, tickets: rows });
  }),
);

adminRouter.post(
  "/support",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const id = String(d.id ?? newId("tk"));
    const rows = await sql`
      INSERT INTO support_tickets (
        id, subject, customer_name, customer_phone, status, priority, assignee,
        linked_order_id, message, channel
      ) VALUES (
        ${id}, ${String(d.subject)}, ${String(d.customerName)}, ${String(d.customerPhone ?? "")},
        ${String(d.status ?? "open")}, ${String(d.priority ?? "medium")},
        ${(d.assignee as string) ?? null}, ${(d.linkedOrderId as string) ?? null},
        ${String(d.message)}, ${String(d.channel ?? "in_app")}
      )
      RETURNING *
    `;
    res.status(201).json({ ok: true, ticket: rows[0] });
  }),
);

adminRouter.patch(
  "/support/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const d = req.body as Record<string, unknown>;
    const rows = await sql`
      UPDATE support_tickets SET
        status = COALESCE(${(d.status as string) ?? null}, status),
        priority = COALESCE(${(d.priority as string) ?? null}, priority),
        assignee = COALESCE(${(d.assignee as string) ?? null}, assignee),
        message = COALESCE(${(d.message as string) ?? null}, message),
        updated_at = NOW()
      WHERE id = ${req.params.id}
      RETURNING *
    `;
    if (!rows[0]) {
      res.status(404).json({ ok: false, error: "Not found" });
      return;
    }
    res.json({ ok: true, ticket: rows[0] });
  }),
);

adminRouter.get(
  "/settings",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT data FROM store_settings WHERE id = 1`;
    res.json({ ok: true, settings: rows[0]?.data ?? {} });
  }),
);

adminRouter.put(
  "/settings",
  adminOnly,
  asyncHandler(async (req, res) => {
    const data = req.body?.settings ?? req.body;
    const rows = await sql`
      INSERT INTO store_settings (id, data) VALUES (1, ${JSON.stringify(data)}::jsonb)
      ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
      RETURNING data
    `;
    res.json({ ok: true, settings: rows[0].data });
  }),
);

adminRouter.get(
  "/staff",
  adminOnly,
  asyncHandler(async (_req, res) => {
    const rows = await sql`SELECT * FROM admin_users ORDER BY created_at`;
    res.json({ ok: true, staff: rows.map((r) => mapAdmin(r)) });
  }),
);

adminRouter.post(
  "/staff",
  adminOnly,
  asyncHandler(async (req: AuthedRequest, res) => {
    if (req.user?.adminRole !== "super_admin") {
      res.status(403).json({ ok: false, error: "Super admin only" });
      return;
    }
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
      role: z.enum(["super_admin", "ops", "support", "finance"]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid staff" });
      return;
    }
    const d = parsed.data;
    const id = newId("a");
    const passwordHash = await hashPassword(d.password);
    const rows = await sql`
      INSERT INTO admin_users (id, name, email, password_hash, role)
      VALUES (${id}, ${d.name}, ${d.email.toLowerCase()}, ${passwordHash}, ${d.role})
      RETURNING *
    `;
    res.status(201).json({ ok: true, admin: mapAdmin(rows[0]) });
  }),
);

/* ---------- MOCK services / bookings ---------- */
adminRouter.get("/services", adminOnly, (_req, res) => {
  res.json({
    ok: true,
    mock: true,
    services: MOCK_SERVICES,
    categories: SERVICE_CATEGORIES,
  });
});

adminRouter.get("/bookings", adminOnly, (_req, res) => {
  res.json({ ok: true, mock: true, bookings: listMockBookings() });
});

adminRouter.post(
  "/bookings/:id/assign",
  adminOnly,
  asyncHandler(async (req, res) => {
    const assignedTo = String(req.body.assignedTo ?? "lmb");
    const assignedName = String(
      req.body.assignedName ??
        (assignedTo === "lmb" ? "LMB (self)" : "Service partner"),
    );
    const booking = assignMockBooking(param(req, "id"), assignedTo, assignedName);
    if (!booking) {
      res.status(404).json({ ok: false, error: "Not found", mock: true });
      return;
    }
    res.json({ ok: true, mock: true, booking });
  }),
);

adminRouter.post(
  "/bookings/:id/advance",
  adminOnly,
  asyncHandler(async (req, res) => {
    const booking = advanceMockBooking(param(req, "id"));
    if (!booking) {
      res.status(404).json({ ok: false, error: "Not found", mock: true });
      return;
    }
    res.json({ ok: true, mock: true, booking });
  }),
);
