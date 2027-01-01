import "dotenv/config";

function splitOrigins(raw: string | undefined) {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  databaseUrl: (process.env.DATABASE_URL ?? "").trim(),
  jwtSecret: process.env.JWT_SECRET ?? "lmb-dev-jwt-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "7d",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() ?? "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() ?? "",
  /** When set, customer login uses Firebase phone OTP and the demo OTP routes are disabled. */
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() ?? "",
  /** Comma-separated browser origins allowed in production (website + admin) */
  corsOrigins: splitOrigins(process.env.CORS_ORIGINS),
};

/** Validate DB URL only when a route needs it — never crash the serverless cold start. */
export function requireDatabaseUrl() {
  if (!env.databaseUrl) {
    throw new Error(
      "DATABASE_URL is missing. Set it in Vercel → Project → Settings → Environment Variables.",
    );
  }
  return env.databaseUrl;
}
