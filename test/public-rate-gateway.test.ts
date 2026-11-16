// R: Verify the public gateway keeps deployed routing and browser behavior while notifying policy.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGateway, createGatewayWithRateAdmission, type Env, type GatewayEnv } from "../src/index.js";
import RATE_POLICY from "../rate-policy.json";

const browserOrigin = "https://image.mk10.org";
function environment(success = true): Env {
  return {
    WORKOS_ISSUER: "https://issuer.test", WORKOS_AUDIENCE: "client_test",
    WORKOS_JWKS_URL: "https://issuer.test/jwks", MODAL_UPSTREAM_URL: "https://private.test",
    MODAL_PROXY_KEY: "fixture-key", MODAL_PROXY_SECRET: "fixture-secret", MAX_REQUEST_BYTES: "1024",
    RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success }) },
  };
}
const principal = { subject: "user_test", organizationId: "org_test", scopes: new Set(["jobs:submit", "artifacts:write"]) };
afterEach(() => vi.unstubAllGlobals());

describe("public rate notification", () => {
  it.each([true, false])("uses the normal gateway with an admission port and no Cloudflare binding (%s)", async allowed => {
    const { RATE_LIMITER: _binding, ...settings } = environment();
    const portableSettings: GatewayEnv = settings;
    const admit = vi.fn().mockResolvedValue(allowed);
    const upstream = vi.fn().mockResolvedValue(new Response("forwarded", { status: 200 }));
    vi.stubGlobal("fetch", upstream);
    const gateway = createGatewayWithRateAdmission(async () => principal, () => ({ admit }), RATE_POLICY);
    const response = await gateway(new Request("https://api.test/v4/jobs", {
      method: "POST", headers: { Authorization: "Bearer fixture-token" },
    }), portableSettings);
    expect(response.status).toBe(allowed ? 200 : 429);
    expect(admit).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^[a-f0-9]{64}$/u));
    expect(upstream).toHaveBeenCalledTimes(allowed ? 1 : 0);
    expect(response.headers.get("X-Image-Rate-Limit")).toBe(String(RATE_POLICY.limit));
    expect("RATE_LIMITER" in portableSettings).toBe(false);
  });

  it("preserves revision preflight without consuming rate or calling upstream", async () => {
    const verify = vi.fn();
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const configured = environment();
    const response = await createGateway(verify)(new Request("https://api.test/v4/jobs", {
      method: "OPTIONS", headers: {
        Origin: browserOrigin, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type,idempotency-key,x-image-contract-revision",
      },
    }), configured);
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("X-Image-Contract-Revision");
    expect(verify).not.toHaveBeenCalled();
    expect(configured.RATE_LIMITER.limit).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each(["/v4/jobs", "/v4/artifacts/uploads"])("preserves native %s request and response ownership", async path => {
    const upstream = vi.fn().mockImplementation(async (request: Request) => {
      expect(request.url).toBe(`https://private.test${path}?mode=test`);
      expect(request.headers.get("Authorization")).toBe("Bearer fixture-token");
      expect(request.headers.get("X-Image-Contract-Revision")).toBe("2026-10-07-r13");
      expect(request.headers.get("Idempotency-Key")).toBe("fixture-id");
      expect(request.headers.get("X-Request-ID")).toBeNull();
      expect(request.headers.get("Modal-Key")).toBe("fixture-key");
      expect(await request.text()).toBe('{"namespace":"fixture"}');
      return new Response('{"meta":{"request_id":"req_native"}}', { status: 202, headers: {
        "X-Request-ID": "req_native", Location: "/v4/jobs/job_fixture", "Idempotent-Replay": "false",
        "Retry-After": "1", "X-Image-Rate-Limit": "5", "X-Modal-Private": "secret",
      } });
    });
    vi.stubGlobal("fetch", upstream);
    const response = await createGateway(async () => principal)(new Request(`https://api.test${path}?mode=test`, {
      method: "POST", headers: {
        Origin: browserOrigin, Authorization: "Bearer fixture-token", "X-Image-Contract-Revision": "2026-10-07-r13",
        "Idempotency-Key": "fixture-id", "X-Request-ID": "caller-forged", "Modal-Key": "forged",
      }, body: '{"namespace":"fixture"}',
    }), environment());
    expect(response.status).toBe(202);
    expect(response.headers.get("X-Request-ID")).toBe("req_native");
    expect(response.headers.get("Location")).toBe("/v4/jobs/job_fixture");
    expect(response.headers.get("Idempotent-Replay")).toBe("false");
    expect(response.headers.get("X-Modal-Private")).toBeNull();
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(browserOrigin);
    const exposed = response.headers.get("Access-Control-Expose-Headers") ?? "";
    for (const header of ["Location", "Idempotent-Replay", "X-Request-ID", "Retry-After", "X-Image-Rate-Limit", "X-Image-Rate-Window-Seconds"]) {
      expect(exposed).toContain(header);
    }
    expect(response.headers.get("X-Image-Rate-Limit")).toBe(String(RATE_POLICY.limit));
    expect(response.headers.get("X-Image-Rate-Window-Seconds")).toBe(String(RATE_POLICY.window_seconds));
  });

  it.each([401, 403, 429])("exposes policy on an existing %s rejection without forwarding", async status => {
    const configured = environment(status !== 429);
    const verify = async () => ({ ...principal, scopes: status === 403 ? new Set<string>() : principal.scopes });
    const upstream = vi.fn(); vi.stubGlobal("fetch", upstream);
    const response = await createGateway(verify)(new Request("https://api.test/v4/jobs", {
      method: "POST", headers: { Origin: browserOrigin, ...(status === 401 ? {} : { Authorization: "Bearer fixture-token" }) },
    }), configured);
    expect(response.status).toBe(status);
    expect(response.headers.get("X-Image-Rate-Limit")).toBe(String(RATE_POLICY.limit));
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain("X-Image-Rate-Limit");
    expect(upstream).not.toHaveBeenCalled();
  });

  it("keeps an unapproved origin denied by the existing CORS policy", async () => {
    const response = await createGateway(async () => principal)(new Request("https://api.test/v4/jobs", {
      method: "OPTIONS", headers: { Origin: "https://other.test", "Access-Control-Request-Method": "POST" },
    }), environment());
    expect(response.status).toBe(403);
    expect(response.headers.has("Access-Control-Allow-Origin")).toBe(false);
  });
});
