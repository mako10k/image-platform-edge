// R: Verify rate notification and identity without Cloudflare runtime dependencies.
import { describe, expect, it, vi } from "vitest";
import { cloudflareRateAdmission } from "../src/cloudflare-rate-limit.js";
import RATE_POLICY from "../rate-policy.json";
import { rateIdentityKey, withRateNotification } from "../src/rate-policy.js";

describe("provider-independent rate policy", () => {
  it.each([200, 401, 403, 413, 429, 503])("owns settings on %s without inventing quota state", async status => {
    const handler = withRateNotification(async () => new Response("unchanged", {
      status, headers: {
        "X-Image-Rate-Limit": "1", "X-Image-Rate-Window-Seconds": "2",
        "Retry-After": "1", "X-Request-ID": "req_application",
      },
    }), RATE_POLICY);
    const response = await handler(new Request("https://api.test/v4/capabilities"), {});
    expect(response.status).toBe(status);
    expect(await response.text()).toBe("unchanged");
    expect(response.headers.get("X-Image-Rate-Limit")).toBe(String(RATE_POLICY.limit));
    expect(response.headers.get("X-Image-Rate-Window-Seconds")).toBe(String(RATE_POLICY.window_seconds));
    expect(response.headers.get("X-Request-ID")).toBe("req_application");
    expect(response.headers.get("Retry-After")).toBe("1");
    expect(response.headers.has("RateLimit-Remaining")).toBe(false);
    expect(response.headers.has("RateLimit-Reset")).toBe(false);
  });

  it("does not impose Cloudflare period constraints on the public notification contract", async () => {
    const handler = withRateNotification(async () => new Response(null, { status: 204 }), {
      schema_version: 1, limit: 200, window_seconds: 90,
    });
    const response = await handler(new Request("https://another-provider.test/healthz"), {});
    expect(response.status).toBe(204);
    expect(response.headers.get("X-Image-Rate-Limit")).toBe("200");
    expect(response.headers.get("X-Image-Rate-Window-Seconds")).toBe("90");
  });

  it("retains organization and subject identity separation", async () => {
    const identity = { organizationId: "org_a", subject: "user_a" };
    const original = await rateIdentityKey(identity);
    expect(original).toMatch(/^[0-9a-f]{64}$/u);
    expect(await rateIdentityKey(identity)).toBe(original);
    expect(await rateIdentityKey({ ...identity, organizationId: "org_b" })).not.toBe(original);
    expect(await rateIdentityKey({ ...identity, subject: "user_b" })).not.toBe(original);
  });

  it("adapts the existing binding decision without another quota or fallback", async () => {
    const limit = vi.fn().mockResolvedValueOnce({ success: true }).mockResolvedValueOnce({ success: false });
    const adapter = cloudflareRateAdmission({ limit });
    expect(await adapter.admit("opaque-key")).toBe(true);
    expect(await adapter.admit("opaque-key")).toBe(false);
    expect(limit.mock.calls).toEqual([[{ key: "opaque-key" }], [{ key: "opaque-key" }]]);
  });
});
