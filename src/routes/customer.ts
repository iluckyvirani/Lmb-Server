import { Router } from "express";
import { sql } from "../db/pool";
import { mapProduct } from "../lib/mappers";
import { param } from "../lib/params";
import { asyncHandler, requireAuth, type AuthedRequest } from "../middleware/auth";
import { loadOrder } from "./checkout";

export const customerRouter = Router();

customerRouter.get(
  "/orders",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`
      SELECT id FROM orders WHERE user_id = ${req.user!.sub} ORDER BY created_at DESC
    `;
    const orders = [];
    for (const r of rows) {
      const o = await loadOrder(String(r.id));
      if (o) orders.push(o);
    }
    res.json({ ok: true, orders });
  }),
);

customerRouter.get(
  "/orders/:id",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const order = await loadOrder(param(req, "id"));
    if (!order || order.userId !== req.user!.sub) {
      res.status(404).json({ ok: false, error: "Order not found" });
      return;
    }
    res.json({ ok: true, order });
  }),
);

customerRouter.get(
  "/wishlist",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const rows = await sql`
      SELECT p.*, v.name AS vendor_name
      FROM wishlists w
      JOIN products p ON p.id = w.product_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE w.user_id = ${req.user!.sub}
      ORDER BY w.created_at DESC
    `;
    res.json({ ok: true, products: rows.map(mapProduct) });
  }),
);

customerRouter.post(
  "/wishlist/:productId",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const productId = req.params.productId;
    const exists = await sql`SELECT id FROM products WHERE id = ${productId}`;
    if (!exists[0]) {
      res.status(404).json({ ok: false, error: "Product not found" });
      return;
    }
    await sql`
      INSERT INTO wishlists (user_id, product_id)
      VALUES (${req.user!.sub}, ${productId})
      ON CONFLICT DO NOTHING
    `;
    res.json({ ok: true });
  }),
);

customerRouter.delete(
  "/wishlist/:productId",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    await sql`
      DELETE FROM wishlists
      WHERE user_id = ${req.user!.sub} AND product_id = ${req.params.productId}
    `;
    res.json({ ok: true });
  }),
);
