import jwt from "jsonwebtoken";
import { env } from "../config/env";

/**
 * Verify a Firebase Auth ID token without a service account:
 * signature is checked against Google's public certs for securetoken.
 * https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
 */
const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getCerts() {
  if (certCache && certCache.expiresAt > Date.now()) return certCache.certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error(`Could not load Firebase certs (${res.status})`);
  const certs = (await res.json()) as Record<string, string>;
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  certCache = { certs, expiresAt: Date.now() + maxAge * 1000 };
  return certs;
}

export type FirebaseClaims = {
  sub: string;
  phone_number?: string;
  auth_time?: number;
};

export async function verifyFirebaseIdToken(idToken: string): Promise<FirebaseClaims> {
  const projectId = env.firebaseProjectId;
  if (!projectId) throw new Error("FIREBASE_PROJECT_ID is not set");

  const decoded = jwt.decode(idToken, { complete: true });
  const kid = decoded?.header.kid;
  if (!kid) throw new Error("Malformed token");

  const certs = await getCerts();
  const cert = certs[kid];
  if (!cert) throw new Error("Unknown signing key");

  const claims = jwt.verify(idToken, cert, {
    algorithms: ["RS256"],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
  }) as FirebaseClaims;

  if (!claims.sub) throw new Error("Token has no subject");
  if (claims.auth_time && claims.auth_time * 1000 > Date.now() + 60_000) {
    throw new Error("Token auth_time is in the future");
  }
  return claims;
}
