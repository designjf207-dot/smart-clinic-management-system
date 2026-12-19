const fs = require("fs");

const env = fs.readFileSync(".env.local", "utf8");
const match = env.match(/^DATABASE_URL=(.+)$/m);
if (!match) {
  console.error("DATABASE_URL is missing in .env.local");
  process.exit(1);
}
const url = match[1].trim().replace(/^["']|["']$/g, "");

const cfg = JSON.parse(fs.readFileSync("drizzle.config.json", "utf8"));
cfg.dbCredentials.url = url;
fs.writeFileSync("drizzle.config.json", JSON.stringify(cfg, null, 2));
console.log("Database settings updated.");
