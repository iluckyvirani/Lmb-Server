import type { Request } from "express";

/** Express 5 params may be `string | string[]`. */
export function param(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");
}
