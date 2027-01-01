import express from "express";
import cors from "cors";
import { env } from "./config/env";
import { healthRouter } from "./routes/health";
import { authCustomerRouter } from "./routes/authCustomer";
import { catalogRouter } from "./routes/catalog";
import { checkoutRouter } from "./routes/checkout";
import { customerRouter } from "./routes/customer";
import { servicesMockRouter } from "./routes/servicesMock";
import { vendorRouter } from "./routes/vendor";
import { adminRouter } from "./routes/admin";
import { servicePartnersPublicRouter } from "./routes/servicePartners";
import { uploadsRouter } from "./routes/uploads";

export function createApp() {
  const app = express();

  const corsOrigin =
    env.corsOrigins.length > 0
      ? env.corsOrigins
      : true; /* reflect request origin in local/dev */

  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: "2mb" }));

  app.get("/", (_req, res) => {
    res.json({
      name: "Luxury Wedding API",
      base: "/api",
      docs: "See server/API_PLAN.md",
      health: { live: "GET /health", db: "GET /health/db" },
      notes: {
        services: "MOCK catalog — Luxury Wedding branded; leads assigned by admin",
        servicePartners: "REAL Neon applications — admin verifies",
        products: "REAL — Neon PostgreSQL",
      },
    });
  });

  app.use("/health", healthRouter);

  app.use("/api/auth", authCustomerRouter);
  app.use("/api", catalogRouter);
  app.use("/api", checkoutRouter);
  app.use("/api", customerRouter);
  app.use("/api", servicesMockRouter);
  app.use("/api/service-partners", servicePartnersPublicRouter);
  app.use("/api/uploads", uploadsRouter);
  app.use("/api/vendor", vendorRouter);
  app.use("/api/admin", adminRouter);

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error("[api]", err);
      const message = err instanceof Error ? err.message : "Server error";
      res.status(500).json({ ok: false, error: message });
    },
  );

  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: "Not found" });
  });

  return app;
}
