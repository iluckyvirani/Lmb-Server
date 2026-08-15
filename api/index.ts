import { createApp } from "../src/app";

/**
 * Vercel serverless entry — Express app as a single function.
 * All routes rewrite here via vercel.json.
 */
const app = createApp();

export default app;
