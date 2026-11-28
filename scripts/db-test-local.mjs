// Starts a throwaway local Postgres (no Docker needed), runs scripts/db-test.mjs
// against it, then stops it and deletes its data directory.
//
//   npm run test:db:local

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const dir = mkdtempSync(join(tmpdir(), "sage-hill-pg-"));
const port = 54329;
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "postgres",
  password: "test",
  port,
  persistent: false,
  onLog: () => {},
});

let code = 1;
try {
  await pg.initialise();
  await pg.start();
  code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("./db-test.mjs", import.meta.url))], {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: `postgres://postgres:test@localhost:${port}/postgres` },
    });
    child.on("exit", (c) => resolve(c ?? 1));
  });
} catch (e) {
  console.error(e);
} finally {
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
