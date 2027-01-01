import { Router } from "express";
import { z } from "zod";
import {
  MOCK_SERVICES,
  SERVICE_CATEGORIES,
  bookingStatusLabel,
  buildServiceTimeline,
} from "../data/mockServices";
import { getBooking, insertBooking, listBookings, type Booking } from "../lib/bookings";
import { orderId } from "../lib/ids";
import { asyncHandler, requireAuth, type AuthedRequest } from "../middleware/auth";

export const servicesMockRouter = Router();

servicesMockRouter.get("/services", (req, res) => {
  const category = String(req.query.category ?? "").trim();
  const vendorId = String(req.query.vendorId ?? "").trim();
  const featured = req.query.featured === "true";
  let list = [...MOCK_SERVICES];
  if (category) list = list.filter((s) => s.category === category);
  if (vendorId) list = list.filter((s) => s.vendorId === vendorId);
  if (featured) list = list.filter((s) => s.featured);
  res.json({ ok: true, mock: true, services: list, categories: SERVICE_CATEGORIES });
});

servicesMockRouter.get("/services/:idOrSlug", (req, res) => {
  const key = req.params.idOrSlug;
  const service = MOCK_SERVICES.find((s) => s.id === key || s.slug === key);
  if (!service) {
    res.status(404).json({ ok: false, error: "Service not found", mock: true });
    return;
  }
  res.json({ ok: true, mock: true, service });
});

servicesMockRouter.post(
  "/bookings",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const schema = z.object({
      serviceId: z.string(),
      preferredDate: z.string().min(8),
      address: z.object({
        fullName: z.string().min(2),
        phone: z.string().min(10),
        email: z.string().optional(),
        addressLine1: z.string().min(3),
        addressLine2: z.string().optional(),
        city: z.string().min(2),
        state: z.string().min(2),
        pincode: z.string().regex(/^\d{6}$/),
      }),
      paymentMethod: z.enum(["cod", "upi", "card"]),
      note: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid booking" });
      return;
    }

    const service = MOCK_SERVICES.find((s) => s.id === parsed.data.serviceId);
    if (!service) {
      res.status(404).json({ ok: false, error: "Service not found", mock: true });
      return;
    }

    const now = new Date().toISOString();
    const booking: Booking = {
      userId: req.user!.sub,
      id: `BK-${orderId().replace("LMB-", "")}`,
      createdAt: now,
      serviceId: service.id,
      serviceSlug: service.slug,
      serviceTitle: service.title,
      serviceCategory: service.category,
      vendorId: "v-lmb",
      vendorName: "Luxury Wedding",
      customerName: parsed.data.address.fullName,
      customerPhone: parsed.data.address.phone,
      preferredDate: parsed.data.preferredDate,
      address: parsed.data.address as Record<string, string>,
      paymentMethod: parsed.data.paymentMethod,
      amount: service.priceFrom,
      status: "booked",
      statusLabel: bookingStatusLabel("booked"),
      timeline: buildServiceTimeline(now),
      note: parsed.data.note,
      assignedTo: "lmb",
      assignedName: "Luxury Wedding (unassigned / self)",
    };
    const saved = await insertBooking(booking);
    res.status(201).json({ ok: true, booking: saved });
  }),
);

servicesMockRouter.get(
  "/bookings",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const bookings = await listBookings({ userId: req.user!.sub });
    res.json({ ok: true, bookings });
  }),
);

servicesMockRouter.get(
  "/bookings/:id",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    const booking = await getBooking(String(req.params.id));
    if (!booking || booking.userId !== req.user!.sub) {
      res.status(404).json({ ok: false, error: "Booking not found" });
      return;
    }
    res.json({ ok: true, booking });
  }),
);
