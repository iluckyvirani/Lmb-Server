import fs from "fs";
import path from "path";
import { query } from "../db/pool";

async function main() {
  const file = path.join(process.cwd(), "sql", "003_bookings.sql");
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
  console.log("bookings migration OK");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
