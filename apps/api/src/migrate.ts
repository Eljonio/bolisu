import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const DIRECTORY = new URL("../migrations/", import.meta.url);
const LOCK_ID = 7_120_001;

/** Forward-only. The advisory lock keeps two deploy jobs from migrating at once. */
export async function migrate(databaseUrl: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const applied: string[] = [];
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(
      "create table if not exists migrations (name text primary key, applied_at timestamptz not null default now())",
    );
    const { rows } = await client.query<{ name: string }>("select name from migrations");
    const done = new Set(rows.map((row) => row.name));
    const files = (await readdir(DIRECTORY)).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !done.has(name))) {
      const sql = await readFile(new URL(file, DIRECTORY), "utf8");
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into migrations (name) values ($1)", [file]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
      applied.push(file);
    }
    return applied;
  } finally {
    await client.end();
  }
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const applied = await migrate(url);
  console.log(applied.length ? `applied ${applied.join(", ")}` : "nothing to apply");
}
