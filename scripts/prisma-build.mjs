import { execFileSync } from "node:child_process";

const cmd = process.platform === "win32" ? "cmd.exe" : "npx";
const baseArgs = process.platform === "win32" ? ["/c", "npx"] : [];

function isLocalhostDbUrl(url) {
  return (
    !url ||
    url.includes("localhost") ||
    url.includes("127.0.0.1") ||
    url.includes("::1")
  );
}

execFileSync(cmd, [...baseArgs, "prisma", "generate"], {
  stdio: "inherit",
});

const dbUrl = process.env.DATABASE_URL || "";
if (dbUrl && !isLocalhostDbUrl(dbUrl)) {
  console.log("[BusCare Build] External PostgreSQL detected — applying Prisma migrations...");
  execFileSync(cmd, [...baseArgs, "prisma", "migrate", "deploy"], {
    stdio: "inherit",
  });
}
