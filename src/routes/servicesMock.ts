import { Router } from "express";
import { z } from "zod";
import {
  BOOKING_ADVANCE,
  MOCK_SERVICES,
  SERVICE_CATEGORIES,
  bookingStatusLabel,
  buildServiceTimeline,
  mockBookings,
  type MockBooking,
} from "../data/mockServices";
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
      res.status(400).json({ ok: false, error: "Invalid booking", mock: true });
      return;
    }

    const service = MOCK_SERVICES.find((s) => s.id === parsed.data.serviceId);
    if (!service) {
      res.status(404).json({ ok: false, error: "Service not found", mock: true });
      return;
    }

    const now = new Date().toISOString();
    const booking: MockBooking = {
      id: `BK-${orderId().replace("LMB-", "")}`,
      createdAt: now,
      serviceId: service.id,
      serviceSlug: service.slug,
      serviceTitle: service.title,
      serviceCategory: service.category,
      vendorId: "v-lmb",
      vendorName: "LMB Bar Market",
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
      assignedName: "LMB (unassigned / self)",
    };
    mockBookings.unshift(booking);
    res.status(201).json({ ok: true, mock: true, booking });
  }),
);

servicesMockRouter.get(
  "/bookings",
  requireAuth("customer"),
  asyncHandler(async (req: AuthedRequest, res) => {
    // Mock store has no user_id; return all for demo or filter by phone later
    void req.user;
    res.json({ ok: true, mock: true, bookings: mockBookings });
  }),
);

servicesMockRouter.get(
  "/bookings/:id",
  requireAuth("customer"),
  asyncHandler(async (req, res) => {
    const booking = mockBookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ ok: false, error: "Booking not found", mock: true });
      return;
    }
    res.json({ ok: true, mock: true, booking });
  }),
);

/** Shared helpers for admin/vendor mock booking ops */
export function listMockBookings(filter?: { vendorId?: string }) {
  if (filter?.vendorId) {
    return mockBookings.filter((b) => b.vendorId === filter.vendorId);
  }
  return mockBookings;
}

export function advanceMockBooking(id: string) {
  const b = mockBookings.find((x) => x.id === id);
  if (!b) return null;
  const next = BOOKING_ADVANCE[b.status];
  if (!next) return b;
  const now = new Date().toISOString();
  let passed = false;
  b.status = next;
  b.statusLabel = bookingStatusLabel(next);
  b.timeline = b.timeline.map((t) => {
    if (t.status === next) {
      passed = true;
      return { ...t, at: now, done: true };
    }
    if (!passed) return { ...t, done: true };
    return t;
  });
  return b;
}

export function assignMockBooking(
  id: string,
  assignedTo: "lmb" | string,
  assignedName: string,
) {
  const b = mockBookings.find((x) => x.id === id);
  if (!b) return null;
  b.assignedTo = assignedTo;
  b.assignedName = assignedName;
  // Public catalog brand stays LMB; assignment is admin-only fulfillment
  b.vendorId = "v-lmb";
  b.vendorName = "LMB Bar Market";
  return b;
}
