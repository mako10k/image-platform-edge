// R: Verify the ordinary build and raw Wrangler keep binding and notification snapshots aligned.
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL, URL as NodeURL } from "node:url";

const repository = fileURLToPath(new NodeURL("../", import.meta.url));
const roots: string[] = [];
function workspace() {
  const root = mkdtempSync(join(tmpdir(), "edge-rate-build-")); roots.push(root);
  for (const path of ["src", "scripts"]) cpSync(join(repository, path), join(root, path), { recursive: true });
  for (const path of ["package.json", "tsconfig.json", "wrangler.jsonc", "rate-policy.json"]) {
    cpSync(join(repository, path), join(root, path));
  }
  symlinkSync(join(repository, "node_modules"), join(root, "node_modules"), "dir");
  return root;
}
function project(root: string, args: string[] = []) {
  return execFileSync(process.execPath, ["scripts/project-rate-policy.mjs", ...args], {
    cwd: root, encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
}
function config(root: string) { return JSON.parse(readFileSync(join(root, "wrangler.jsonc"), "utf8")); }
afterEach(() => { vi.unstubAllGlobals(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe("Cloudflare deployment projection", () => {
  it("assembles changed policy without modifying unrelated provider settings", () => {
    const root = workspace(); const before = config(root);
    writeFileSync(join(root, "rate-policy.json"), JSON.stringify({ schema_version: 1, limit: 77, window_seconds: 10 }));
    project(root);
    const expected = structuredClone(before);
    expected.ratelimits.find((binding: { name: string }) => binding.name === "RATE_LIMITER").simple = { limit: 77, period: 10 };
    expect(config(root)).toEqual(expected);
    expect(readFileSync(join(root, "src/cloudflare-rate-settings.generated.ts"), "utf8")).toContain('"limit":77,"window_seconds":10');
  });

  it("keeps an unassembled edit out of raw snapshots without refusing the build", () => {
    const root = workspace(); const before = readFileSync(join(root, "wrangler.jsonc"), "utf8");
    const assembled = config(root).ratelimits.find((binding: { name: string }) => binding.name === "RATE_LIMITER").simple;
    writeFileSync(join(root, "rate-policy.json"), JSON.stringify({ schema_version: 1, limit: assembled.limit + 1, window_seconds: 60 }));
    expect(() => project(root, ["--snapshot"])).not.toThrow();
    expect(readFileSync(join(root, "wrangler.jsonc"), "utf8")).toBe(before);
    expect(readFileSync(join(root, "src/cloudflare-rate-settings.generated.ts"), "utf8")).toContain(`"limit":${assembled.limit},"window_seconds":${assembled.period}`);
  });

  it("uses matching settings through raw Wrangler and then the unchanged npm build entrypoint", async () => {
    const root = workspace();
    const assembled = config(root).ratelimits.find((binding: { name: string }) => binding.name === "RATE_LIMITER").simple;
    const nextLimit = assembled.limit + 1;
    writeFileSync(join(root, "rate-policy.json"), JSON.stringify({ schema_version: 1, limit: nextLimit, window_seconds: 60 }));
    const childEnv = { ...process.env, WRANGLER_SEND_METRICS: "false" };
    const raw = execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "deploy", "--dry-run", "--outdir", "dist"], {
      cwd: root, encoding: "utf8", env: childEnv,
    });
    expect(raw).toContain(`${assembled.limit} requests/${assembled.period}s`);
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const publicJwk = await exportJWK(publicKey);
    const token = await new SignJWT({ org_id: "org_fixture", scope: "artifacts:read" })
      .setProtectedHeader({ alg: "RS256", kid: "build-fixture" })
      .setIssuer("https://issuer.test").setAudience("fixture").setSubject("user_fixture")
      .setIssuedAt().setExpirationTime("5m").sign(privateKey);
    const mockTransport = () => vi.stubGlobal("fetch", vi.fn(async (input: Request | URL | string) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : input.href;
      return url === "https://issuer.test/jwks"
        ? Response.json({ keys: [{ ...publicJwk, kid: "build-fixture", alg: "RS256", use: "sig" }] })
        : new Response("ok", { status: 200 });
    }));
    mockTransport();
    const environment = {
      WORKOS_ISSUER: "https://issuer.test", WORKOS_AUDIENCE: "fixture", WORKOS_JWKS_URL: "https://issuer.test/jwks",
      MODAL_UPSTREAM_URL: "https://private.test", MODAL_PROXY_KEY: "fixture", MODAL_PROXY_SECRET: "fixture",
      MAX_REQUEST_BYTES: "1024", RATE_LIMITER: { limit: async () => ({ success: true }) },
    };
    const request = () => new Request("https://api.test/healthz", { headers: { Authorization: "Bearer " + token } });
    const rawModule = await import(/* @vite-ignore */ pathToFileURL(join(root, "dist/index.js")).href + "?snapshot=raw");
    const rawResponse = await rawModule.default.fetch(request(), environment);
    expect(rawResponse.status).toBe(200);
    expect(rawResponse.headers.get("X-Image-Rate-Limit")).toBe(String(assembled.limit));

    const built = execFileSync("npm", ["run", "build"], {
      cwd: root, encoding: "utf8", env: childEnv,
    });
    expect(built).toContain(`${nextLimit} requests/60s`);
    expect(config(root).ratelimits.find((binding: { name: string }) => binding.name === "RATE_LIMITER").simple.limit).toBe(nextLimit);
    mockTransport();
    const builtModule = await import(/* @vite-ignore */ pathToFileURL(join(root, "dist/index.js")).href + "?snapshot=assembled");
    const builtResponse = await builtModule.default.fetch(request(), environment);
    expect(builtResponse.status).toBe(200);
    expect(builtResponse.headers.get("X-Image-Rate-Limit")).toBe(String(nextLimit));
  }, 60_000);
});
