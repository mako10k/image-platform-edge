// R: Assemble Cloudflare rate configuration and compile its notification snapshot.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const path = new URL("wrangler.jsonc", root);
const original = readFileSync(path, "utf8");
const parsed = ts.parseConfigFileTextToJson(fileURLToPath(path), original);
if (parsed.error) throw new Error("Invalid Wrangler JSONC");
const config = parsed.config;
const bindings = config.ratelimits.filter(binding => binding.name === "RATE_LIMITER");
if (bindings.length !== 1) throw new Error("Expected the existing RATE_LIMITER binding");
const binding = bindings[0];
if (!process.argv.includes("--snapshot")) {
  const policy = JSON.parse(readFileSync(new URL("rate-policy.json", root), "utf8"));
  if (policy.schema_version !== 1 || !Number.isSafeInteger(policy.limit) || policy.limit <= 0 ||
      !Number.isSafeInteger(policy.window_seconds) || policy.window_seconds <= 0) {
    throw new Error("Invalid rate-policy.json");
  }
  // This platform constraint belongs to the Cloudflare adapter, not the pure contract.
  if (![10, 60].includes(policy.window_seconds)) {
    throw new Error("Cloudflare rate binding supports a 10 or 60 second period");
  }
  if (binding.simple.limit !== policy.limit || binding.simple.period !== policy.window_seconds) {
    binding.simple = { ...binding.simple, limit: policy.limit, period: policy.window_seconds };
    writeFileSync(path, JSON.stringify(config, null, 2) + "\n");
  }
}
// Raw Wrangler already loaded the static config. Compile that config's metadata;
// do not re-project an edited source policy or reject a previously built snapshot.
const snapshot = { schema_version: 1, limit: binding.simple.limit, window_seconds: binding.simple.period };
const output = `// R: Supply notification metadata for the assembled Cloudflare deployment; generated, do not edit.\n` +
  `import type { RatePolicy } from "./rate-policy.js";\n` +
  `export const CLOUDFLARE_RATE_POLICY: Readonly<RatePolicy> = Object.freeze(${JSON.stringify(snapshot)});\n`;
writeFileSync(new URL("src/cloudflare-rate-settings.generated.ts", root), output);
