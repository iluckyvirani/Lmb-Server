import { sql } from "../db/pool";
import {
  BOOKING_ADVANCE,
  bookingStatusLabel,
  type MockBooking,
} from "../data/mockServices";

export type Booking = MockBooking & { userId: string | null };

type TimelineStep = Booking["timeline"][number];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapBooking(r: Record<string, any>): Booking {
  const status = String(r.status);
  return {
    id: String(r.id),
    userId: r.user_id ? String(r.user_id) : null,
    createdAt: new Date(r.created_at).toISOString(),
    serviceId: String(r.service_id),
    serviceSlug: String(r.service_slug),
    serviceTitle: String(r.service_title),
    serviceCategory: r.service_category ?? undefined,
    vendorId: String(r.vendor_id),
    vendorName: String(r.vendor_name),
    customerName: String(r.customer_name),
    customerPhone: String(r.customer_phone),
    preferredDate: String(r.preferred_date),
    address: (r.address ?? {}) as Record<string, string>,
    paymentMethod: String(r.payment_method),
    amount: Number(r.amount ?? 0),
    status,
    statusLabel: bookingStatusLabel(status),
    timeline: (r.timeline ?? []) as TimelineStep[],
    note: r.note ?? undefined,
    assignedTo: String(r.assigned_to),
    assignedName: String(r.assigned_name),
  };
}

export async function insertBooking(b: Booking) {
  const rows = await sql`
    INSERT INTO bookings (
      id, user_id, service_id, service_slug, service_title, service_category,
      vendor_id, vendor_name, customer_name, customer_phone, preferred_date,
      address, payment_method, amount, status, timeline, note,
      assigned_to, assigned_name, created_at
    ) VALUES (
      ${b.id}, ${b.userId}, ${b.serviceId}, ${b.serviceSlug}, ${b.serviceTitle},
      ${b.serviceCategory ?? null}, ${b.vendorId}, ${b.vendorName},
      ${b.customerName}, ${b.customerPhone}, ${b.preferredDate},
      ${JSON.stringify(b.address)}::jsonb, ${b.paymentMethod}, ${b.amount},
      ${b.status}, ${JSON.stringify(b.timeline)}::jsonb, ${b.note ?? null},
      ${b.assignedTo}, ${b.assignedName}, ${b.createdAt}
    )
    RETURNING *
  `;
  return mapBooking(rows[0]);
}

export async function listBookings(filter: { vendorId?: string; userId?: string } = {}) {
  let rows;
  if (filter.userId) {
    rows = await sql`SELECT * FROM bookings WHERE user_id = ${filter.userId} ORDER BY created_at DESC`;
  } else if (filter.vendorId) {
    rows = await sql`SELECT * FROM bookings WHERE vendor_id = ${filter.vendorId} ORDER BY created_at DESC`;
  } else {
    rows = await sql`SELECT * FROM bookings ORDER BY created_at DESC`;
  }
  return rows.map(mapBooking);
}

export async function getBooking(id: string) {
  const rows = await sql`SELECT * FROM bookings WHERE id = ${id}`;
  return rows[0] ? mapBooking(rows[0]) : null;
}

/** Bookings by user id, or legacy/guest rows matching the last 10 phone digits. */
export async function listBookingsForUser(userId: string, phone: string) {
  const digits = phone.replace(/\D/g, "").slice(-10);
  const rows = await sql`
    SELECT * FROM bookings
    WHERE user_id = ${userId}
       OR (${digits} <> '' AND right(regexp_replace(customer_phone, '\\D', '', 'g'), 10) = ${digits})
    ORDER BY created_at DESC
  `;
  return rows.map(mapBooking);
}

export async function countBookingsByUser() {
  const rows = await sql`
    SELECT user_id, COUNT(*)::int AS c FROM bookings
    WHERE user_id IS NOT NULL GROUP BY user_id
  `;
  return new Map(rows.map((r) => [String(r.user_id), Number(r.c)]));
}

export async function countBookings() {
  const rows = await sql`SELECT COUNT(*)::int AS c FROM bookings`;
  return Number(rows[0]?.c ?? 0);
}

/**
 * Move a booking to its next status. When `vendorId` is given, only that
 * vendor's bookings can be advanced.
 */
export async function advanceBooking(id: string, opts: { vendorId?: string } = {}) {
  const b = await getBooking(id);
  if (!b || (opts.vendorId && b.vendorId !== opts.vendorId)) return null;
  const next = BOOKING_ADVANCE[b.status];
  if (!next) return b;

  const now = new Date().toISOString();
  let passed = false;
  const timeline = b.timeline.map((t) => {
    if (t.status === next) {
      passed = true;
      return { ...t, at: now, done: true };
    }
    if (!passed) return { ...t, done: true };
    return t;
  });

  const rows = await sql`
    UPDATE bookings
    SET status = ${next}, timeline = ${JSON.stringify(timeline)}::jsonb
    WHERE id = ${id} AND status = ${b.status}
    RETURNING *
  `;
  return rows[0] ? mapBooking(rows[0]) : getBooking(id);
}

export async function assignBooking(id: string, assignedTo: string, assignedName: string) {
  // Public catalog brand stays LMB; assignment is admin-only fulfillment
  const rows = await sql`
    UPDATE bookings
    SET assigned_to = ${assignedTo}, assigned_name = ${assignedName},
        vendor_id = 'v-lmb', vendor_name = 'LMB Bar Market'
    WHERE id = ${id}
    RETURNING *
  `;
  return rows[0] ? mapBooking(rows[0]) : null;
}
