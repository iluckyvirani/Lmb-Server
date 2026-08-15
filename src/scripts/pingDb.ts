import "dotenv/config";
import { pingDatabase } from "../db/pool";

async function run() {
  try {
    const row = await pingDatabase();
    console.log("Neon connected ✓");
    console.log("NOW:", row.now);
    console.log("VERSION:", String(row.version).split("\n")[0]);
  } catch (err) {
    console.error("Neon ping failed:");
    console.error(err);
    process.exitCode = 1;
  }
}

void run();
