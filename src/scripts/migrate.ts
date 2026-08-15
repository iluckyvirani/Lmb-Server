import fs from "fs";
import path from "path";
import { query } from "../db/pool";

/** Run schema SQL statement-by-statement (Neon HTTP driver). */
export async function runMigration() {
  const file = path.join(process.cwd(), "sql", "001_schema.sql");
  const raw = fs.readFileSync(file, "utf8");
  const statements = raw
    .split(";")
    .map((s) =>
      s
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((s) => s.length > 0);

  for (const statement of statements) {
    await query(statement);
  }
}

const isDirect =
  typeof require !== "undefined" &&
  require.main === module;

if (isDirect) {
  runMigration()
    .then(() => {
      console.log("Migration OK");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Migration failed", err);
      process.exit(1);
    });
}
