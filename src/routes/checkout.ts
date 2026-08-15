import { Router } from "express";
import { z } from "zod";
import { sql } from "../db/pool";
import {
  buildProductTimeline,
  isMetroPincode,
  shippingFeeForVendor,
  statusLabel,
} from "../lib/auth";
import { newId, orderId } from "../lib/ids";
import { asyncHandler, requireAuth, type AuthedRequest } from "../middleware/auth";

export const checkoutRouter = Router();

const addressSchema = z.object({
  fullName: z.string().min(2),
  phone: z.string().min(10),
  email: z.string().email().or(z.literal("")).optional(),
  addressLine1: z.string().min(3),
  addressLine2: z.string().optional(),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().regex(/^\d{6}$/),
});

const lineSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().positive(),
});

function expectedDelivery(pincode: string, min: number, max: number) {
  const days = isMetroPincode(pincode) ? min : max;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

checkoutRouter.post(
  "/quote",
  asyncHandler(async (req, res) => {
    const schema = z.object({
      lines: z.array(lineSchema).min(1),
      pincode: z.string().regex(/^\d{6}$/).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid quote request" });
      return;
    }

    const ids = parsed.data.lines.map((l) => l.productId);
    const products = await sql`
      SELECT p.*, v.name AS vendor_name
      FROM products p
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ANY(${ids}) AND p.status IN ('active', 'published')
    `;
    const byId = new Map(products.map((p) => [String(p.id), p]));

    const groups = new Map<
      string,
      { vendorId: string; vendorName: string; subtotal: number; lines: unknown[] }
    >();

    for (const line of parsed.data.lines) {
      const p = byId.get(line.productId);
      if (!p) {
        res.status(400).json({ ok: false, error: `Product missing: ${line.productId}` });
        return;
      }
      if (Number(p.stock) < line.quantity) {
        res.status(400).json({ ok: false, error: `Insufficient stock for ${p.title}` });
        return;
      }
      const g =
        groups.get(String(p.vendor_id)) ??
        {
          vendorId: String(p.vendor_id),
          vendorName: String(p.vendor_name),
          subtotal: 0,
          lines: [],
        };
      const unit = Number(p.price);
      g.subtotal += unit * line.quantity;
      g.lines.push({
        productId: p.id,
        title: p.title,
        image: (p.images as string[])?.[0] ?? "",
        quantity: line.quantity,
        unitPrice: unit,
        deliveryDaysMin: Number(p.delivery_days_min),
        deliveryDaysMax: Number(p.delivery_days_max),
      });
      groups.set(String(p.vendor_id), g);
    }

    const shipments = [...groups.values()].map((g) => ({
      ...g,
      shipping: shippingFeeForVendor(g.subtotal),
    }));
    const subtotal = shipments.reduce((s, x) => s + x.subtotal, 0);
    const shipping = shipments.reduce((s, x) => s + x.shipping, 0);
    const settingsRows = await sql`SELECT data FROM store_settings WHERE id = 1`;
    const settingsData = (settingsRows[0]?.data ?? {}) as Record<string, unknown>;
    const commissionPct = Math.min(
      50,
      Math.max(0, Number(settingsData.productCommissionPercent ?? 10)),
    );
    const platformFee = Math.round((subtotal * commissionPct) / 100);

    res.json({
      ok: true,
      quote: {
        subtotal,
        shipping,
        platformFee,
        commissionPercent: commissionPct,
        total: subtotal + shipping + platformFee,
        metro: parsed.data.pincode ? isMetroPincode(parsed.data.pincode) : null,
        shipments,
      },
    });
  }),
);

checkoutRouter.post(
  "/orders",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const schema = z.object({
      lines: z.array(lineSchema).min(1),
      address: addressSchema,
      paymentMethod: z.enum(["cod", "upi", "card"]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid checkout payload" });
      return;
    }

    const { lines, address, paymentMethod } = parsed.data;
    const ids = lines.map((l) => l.productId);
    const products = await sql`
      SELECT p.*, v.name AS vendor_name
      FROM products p
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ANY(${ids}) AND p.status IN ('active', 'published')
    `;
    const byId = new Map(products.map((p) => [String(p.id), p]));

    type Group = {
      vendorId: string;
      vendorName: string;
      subtotal: number;
      lines: {
        productId: string;
        title: string;
        image: string;
        quantity: number;
        unitPrice: number;
        deliveryDaysMin: number;
        deliveryDaysMax: number;
      }[];
    };
    const groups = new Map<string, Group>();

    for (const line of lines) {
      const p = byId.get(line.productId);
      if (!p) {
        res.status(400).json({ ok: false, error: `Product missing: ${line.productId}` });
        return;
      }
      if (Number(p.stock) < line.quantity) {
        res.status(400).json({ ok: false, error: `Insufficient stock for ${p.title}` });
        return;
      }
      const g =
        groups.get(String(p.vendor_id)) ??
        {
          vendorId: String(p.vendor_id),
          vendorName: String(p.vendor_name),
          subtotal: 0,
          lines: [],
        };
      const unit = Number(p.price);
      g.subtotal += unit * line.quantity;
      g.lines.push({
        productId: String(p.id),
        title: String(p.title),
        image: ((p.images as string[]) ?? [])[0] ?? "",
        quantity: line.quantity,
        unitPrice: unit,
        deliveryDaysMin: Number(p.delivery_days_min),
        deliveryDaysMax: Number(p.delivery_days_max),
      });
      groups.set(String(p.vendor_id), g);
    }

    const shipmentList = [...groups.values()].map((g) => ({
      ...g,
      shipping: shippingFeeForVendor(g.subtotal),
    }));
    const subtotal = shipmentList.reduce((s, x) => s + x.subtotal, 0);
    const shipping = shipmentList.reduce((s, x) => s + x.shipping, 0);
    const settingsRows = await sql`SELECT data FROM store_settings WHERE id = 1`;
    const settingsData = (settingsRows[0]?.data ?? {}) as Record<string, unknown>;
    const commissionPct = Math.min(
      50,
      Math.max(0, Number(settingsData.productCommissionPercent ?? 10)),
    );
    const platformFee = Math.round((subtotal * commissionPct) / 100);
    const total = subtotal + shipping + platformFee;
    const oid = orderId();
    const now = new Date().toISOString();

    await sql`
      INSERT INTO orders (
        id, user_id, customer_name, customer_phone, address, payment_method,
        subtotal, shipping, platform_fee, total, status_label
      ) VALUES (
        ${oid}, ${req.user!.sub}, ${address.fullName}, ${address.phone},
        ${JSON.stringify(address)}, ${paymentMethod},
        ${subtotal}, ${shipping}, ${platformFee}, ${total}, ${statusLabel("ordered")}
      )
    `;

    for (const g of shipmentList) {
      const shId = newId("sh");
      const minD = Math.min(...g.lines.map((l) => l.deliveryDaysMin));
      const maxD = Math.max(...g.lines.map((l) => l.deliveryDaysMax));
      const eta = expectedDelivery(address.pincode, minD, maxD);
      const timeline = buildProductTimeline(now);

      await sql`
        INSERT INTO order_shipments (
          id, order_id, vendor_id, vendor_name, tracking_id, courier, status, kind,
          expected_delivery, timeline
        ) VALUES (
          ${shId}, ${oid}, ${g.vendorId}, ${g.vendorName}, '', 'Pending assign',
          'ordered', 'product', ${eta}, ${JSON.stringify(timeline)}
        )
      `;

      for (const line of g.lines) {
        await sql`
          INSERT INTO order_items (shipment_id, product_id, title, image, quantity, unit_price)
          VALUES (${shId}, ${line.productId}, ${line.title}, ${line.image}, ${line.quantity}, ${line.unitPrice})
        `;
        await sql`
          UPDATE products SET stock = GREATEST(stock - ${line.quantity}, 0), updated_at = NOW()
          WHERE id = ${line.productId}
        `;
      }
    }

    await sql`
      INSERT INTO payments (
        id, ref_type, ref_id, customer_name, vendor_name, method, amount, status, gateway_ref
      ) VALUES (
        ${`PAY-${oid}`}, 'order', ${oid}, ${address.fullName},
        ${shipmentList.map((s) => s.vendorName).join(", ")},
        ${paymentMethod}, ${total},
        ${paymentMethod === "cod" ? "pending" : "paid"},
        ${paymentMethod === "cod" ? null : `GW-${Date.now()}`}
      )
    `;

    const order = await loadOrder(oid);
    res.status(201).json({ ok: true, order });
  }),
);

export async function loadOrder(orderIdValue: string) {
  const orders = await sql`SELECT * FROM orders WHERE id = ${orderIdValue}`;
  const order = orders[0];
  if (!order) return null;

  const shipments = await sql`
    SELECT * FROM order_shipments WHERE order_id = ${orderIdValue} ORDER BY id
  `;
  const mapped = [];
  for (const sh of shipments) {
    const items = await sql`
      SELECT * FROM order_items WHERE shipment_id = ${sh.id}
    `;
    mapped.push({
      id: sh.id,
      vendorId: sh.vendor_id,
      vendorName: sh.vendor_name,
      trackingId: sh.tracking_id,
      courier: sh.courier,
      status: sh.status,
      kind: sh.kind,
      expectedDelivery: sh.expected_delivery,
      note: sh.note,
      timeline: sh.timeline ?? [],
      lines: items.map((it) => ({
        id: it.id,
        type: "product",
        productId: it.product_id,
        title: it.title,
        image: it.image,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        vendorId: sh.vendor_id,
      })),
    });
  }

  return {
    id: order.id,
    createdAt: order.created_at,
    userId: order.user_id,
    customerName: order.customer_name,
    customerPhone: order.customer_phone,
    address: order.address,
    paymentMethod: order.payment_method,
    subtotal: Number(order.subtotal),
    shipping: Number(order.shipping),
    platformFee: Number(order.platform_fee),
    total: Number(order.total),
    statusLabel: order.status_label,
    shipments: mapped,
  };
}
