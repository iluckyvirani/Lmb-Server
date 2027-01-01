import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { env } from "../config/env";

export type JwtRole = "customer" | "vendor" | "admin";

export type JwtPayload = {
  sub: string;
  role: JwtRole;
  email?: string;
  phone?: string;
  adminRole?: string;
};

/** Never sign or accept tokens with the public fallback secret in production. */
function jwtSecret() {
  const isProd = env.nodeEnv === "production" || Boolean(process.env.VERCEL);
  if (isProd && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing. Set it in Vercel → Project → Settings → Environment Variables.");
  }
  return env.jwtSecret;
}

export function signToken(payload: JwtPayload) {
  return jwt.sign(payload, jwtSecret(), {
    expiresIn: env.jwtExpiresIn as jwt.SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, jwtSecret()) as JwtPayload;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function comparePassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function shippingFeeForVendor(subtotal: number) {
  return subtotal >= 4999 ? 0 : 149;
}

export const METRO_PREFIXES = ["11", "12", "40", "56", "50", "60", "70", "38", "41", "30"];

export function isMetroPincode(pincode: string) {
  return METRO_PREFIXES.some((p) => pincode.startsWith(p));
}

export function buildProductTimeline(createdAt: string) {
  return [
    { status: "ordered", label: "Ordered", at: createdAt, done: true },
    { status: "packed", label: "Packed", at: "", done: false },
    { status: "shipped", label: "Shipped", at: "", done: false },
    {
      status: "out_for_delivery",
      label: "Out for delivery",
      at: "",
      done: false,
    },
    { status: "delivered", label: "Delivered", at: "", done: false },
  ];
}

export const ORDER_ADVANCE: Record<string, string> = {
  ordered: "packed",
  packed: "shipped",
  shipped: "out_for_delivery",
  out_for_delivery: "delivered",
};

export function statusLabel(status: string) {
  const map: Record<string, string> = {
    ordered: "Ordered",
    packed: "Packed",
    shipped: "Shipped",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    cancelled: "Cancelled",
  };
  return map[status] ?? status;
}
