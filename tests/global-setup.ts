import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://pharma:pharma@localhost:5432/pharma_os_test?schema=public";
  const env = { ...process.env, DATABASE_URL: url, DIRECT_URL: url, TZ: "Africa/Cairo" };
  // Non-destructive: apply pending migrations; tests create their own uniquely named data.
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { env: { ...env, SEED_OWNER_PASSWORD: "Owner12345" }, stdio: "pipe" });
}
