import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createApp } from "../src/app";

/**
 * Vercel serverless entry.
 * Export an explicit (req, res) handler — more reliable than exporting Express alone.
 */
const app = createApp();

export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req, res);
}
