import { sql } from "../db/pool";

/** Add vendor ID-proof document column */
async function main() {
  await sql`
    ALTER TABLE vendors
    ADD COLUMN IF NOT EXISTS id_proof_url TEXT NOT NULL DEFAULT ''
  `;
  console.log("vendor id_proof_url migration OK");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
