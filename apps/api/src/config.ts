function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export type Config = {
  databaseUrl: string;
  publicUrl: string;
  port: number;
  poolSize: number;
  rateLimitPerMinute: number;
  sessionDays: number;
};

export function loadConfig(): Config {
  return {
    databaseUrl: required("DATABASE_URL"),
    publicUrl: required("PUBLIC_URL"),
    port: Number(process.env.PORT ?? 3000),
    poolSize: Number(process.env.DB_POOL_SIZE ?? 10),
    rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 300),
    sessionDays: Number(process.env.SESSION_DAYS ?? 90),
  };
}
