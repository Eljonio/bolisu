import pg from "pg";

/** bigint columns hold amounts and sequence numbers that the contract keeps in the safe range. */
pg.types.setTypeParser(pg.types.builtins.INT8, (text) => {
  const value = Number(text);
  if (!Number.isSafeInteger(value)) throw new Error("bigint outside the safe integer range");
  return value;
});

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function connect(databaseUrl: string, poolSize: number): Db {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: poolSize,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
}

export async function transaction<T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  try {
    await tx.query("begin");
    const result = await work(tx);
    await tx.query("commit");
    return result;
  } catch (error) {
    await tx.query("rollback").catch(() => {});
    throw error;
  } finally {
    tx.release();
  }
}
