import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// drizzle-kit no hereda `.env.local` de Next; lo cargamos explícito.
// Si no existe, el default apunta al archivo SQLite local.
config({ path: ".env.local" });

const url = process.env.TURSO_DATABASE_URL ?? "file:./.tmp/dev.db";
const authToken = process.env.TURSO_AUTH_TOKEN;

export default defineConfig({
  out: "./drizzle",
  schema: "./src/lib/db/schema.ts",
  dialect: "turso",
  dbCredentials: {
    url,
    ...(authToken ? { authToken } : {}),
  },
});
