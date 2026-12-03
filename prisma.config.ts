import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "prisma/config";

function loadDatabaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return undefined;
  const content = fs.readFileSync(envPath, "utf8");
  const match = content.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m);
  return match?.[1];
}

const databaseUrl = loadDatabaseUrl();

export default defineConfig({
  schema: "prisma/schema.prisma",
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
