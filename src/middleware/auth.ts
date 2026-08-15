import type { NextFunction, Request, Response } from "express";
import { verifyToken, type JwtPayload, type JwtRole } from "../lib/auth";

export type AuthedRequest = Request & { user?: JwtPayload };

export function requireAuth(...roles: JwtRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      res.status(401).json({ ok: false, error: "Unauthorized" });
      return;
    }
    try {
      const payload = verifyToken(header.slice(7));
      if (roles.length && !roles.includes(payload.role)) {
        res.status(403).json({ ok: false, error: "Forbidden" });
        return;
      }
      req.user = payload;
      next();
    } catch {
      res.status(401).json({ ok: false, error: "Invalid token" });
    }
  };
}

export function asyncHandler(
  fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}
