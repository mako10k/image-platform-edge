// R: Verify private-origin transport preserves caller contracts across hosting providers.
import { afterEach, describe, expect, it, vi } from "vitest";
import { configuredPrivateUpstream, forwardPrivateUpstream } from "../src/upstream-transport.js";

const modal = { MODAL_UPSTREAM_URL: "https://old.example", MODAL_PROXY_KEY: "old-key", MODAL_PROXY_SECRET: "old-secret" };
const generic = { PRIVATE_UPSTREAM_URL: "https://new.example", PRIVATE_UPSTREAM_HEADERS_JSON: JSON.stringify({ "X-Image-Origin-Key": "new-key", "X-Image-Origin-Secret": "new-secret" }) };
afterEach(() => vi.unstubAllGlobals());

describe("private upstream configuration", () => {
  it("preserves Modal fallback when generic configuration is absent and supports restoring it", () => {
    expect(configuredPrivateUpstream(modal).ownedHeaders).toEqual({ "Modal-Key": "old-key", "Modal-Secret": "old-secret" });
    expect(configuredPrivateUpstream({ ...modal, ...generic }).url.hostname).toBe("new.example");
    expect(configuredPrivateUpstream(modal).url.hostname).toBe("old.example");
  });
  it.each([
    { PRIVATE_UPSTREAM_URL: generic.PRIVATE_UPSTREAM_URL },
    { ...generic, PRIVATE_UPSTREAM_HEADERS_JSON: "{}" },
    { ...generic, PRIVATE_UPSTREAM_HEADERS_JSON: '{"Authorization":"replace"}' },
    { ...generic, PRIVATE_UPSTREAM_HEADERS_JSON: '{"X-Test":1}' },
    { ...generic, PRIVATE_UPSTREAM_URL: "http://new.example" },
  ])("rejects incomplete outer authentication without silently selecting another origin", (env) => {
    expect(() => configuredPrivateUpstream({ ...modal, ...env })).toThrow();
  });
});

for (const [mode, env, secretName, secretValue] of [
  ["Modal", modal, "Modal-Key", "old-key"],
  ["generic", generic, "X-Image-Origin-Key", "new-key"],
] as const) {
  describe(mode, () => {
    it.each(["/v1/jobs?cursor=a%2Fb", "/v4/jobs?cursor=a%2Fb"])("preserves body, token, path and manual redirect for %s", async (path) => {
      const fetcher = vi.fn(async (request: Request) => {
        expect(request.url).toBe(`https://${mode === "Modal" ? "old" : "new"}.example${path}`);
        expect(request.redirect).toBe("manual");
        expect(request.headers.get("authorization")).toBe("Bearer original");
        expect(request.headers.get(secretName)).toBe(secretValue);
        expect(request.headers.get("x-principal-id")).toBeNull();
        expect(request.headers.get("x-request-id")).toBe(path.startsWith("/v4") ? null : "edge-id");
        expect(await request.text()).toBe('{"same":true}');
        return new Response("redirect", { status: 307, headers: { Location: "https://elsewhere.example", [secretName]: "do-not-return", "X-Modal-Trace": "private", "X-Request-ID": "app-id" } });
      });
      vi.stubGlobal("fetch", fetcher);
      const bytes = new TextEncoder().encode('{"same":true}');
      const response = await forwardPrivateUpstream(new Request(`https://public.example${path}`, { method: "POST", headers: { Authorization: "Bearer forged", [secretName]: "forged", "X-Principal-ID": "forged", "X-Request-ID": "forged", "Content-Type": "application/json" } }), bytes.buffer as ArrayBuffer, configuredPrivateUpstream(env), "Bearer original", "edge-id");
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(307);
      expect(response.headers.get(secretName)).toBeNull();
      expect(response.headers.get("x-modal-trace")).toBeNull();
      expect(response.headers.get("x-request-id")).toBe(path.startsWith("/v4") ? "app-id" : "edge-id");
      expect(response.headers.get("location")).toBe("https://elsewhere.example");
    });
  });
}

describe.each([modal, generic])("gateway entrypoint with either private transport", (transport) => {
  it("forwards authenticated health with outer credentials and preserves scope/rate denial", async () => {
    const { createGateway } = await import("../src/index.js");
    const fetcher = vi.fn().mockResolvedValue(new Response("healthy"));
    vi.stubGlobal("fetch", fetcher);
    const env = { ...transport, WORKOS_ISSUER: "https://issuer.example", WORKOS_AUDIENCE: "audience", WORKOS_JWKS_URL: "https://issuer.example/jwks", MAX_REQUEST_BYTES: "1024", RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) } };
    const handler = createGateway(vi.fn().mockResolvedValue({ subject: "user", organizationId: "org", scopes: new Set<string>() }));
    const health = await handler(new Request("https://public.example/health", { headers: { Authorization: "Bearer valid" } }), env);
    expect(health.status).toBe(200);
    const forwarded = fetcher.mock.calls[0]?.[0] as Request;
    for (const [name, value] of Object.entries(configuredPrivateUpstream(transport).ownedHeaders)) expect(forwarded.headers.get(name)).toBe(value);
    fetcher.mockClear();
    const denied = await handler(new Request("https://public.example/v4/jobs", { method: "POST", headers: { Authorization: "Bearer valid" } }), env);
    expect(denied.status).toBe(403);
    env.RATE_LIMITER.limit.mockResolvedValue({ success: false });
    const limited = await handler(new Request("https://public.example/health", { headers: { Authorization: "Bearer valid" } }), env);
    expect(limited.status).toBe(429);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("keeps health authenticated and browser preflight local", async () => {
    const { createGateway } = await import("../src/index.js");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const verify = vi.fn();
    const handler = createGateway(verify);
    const env = { ...transport, WORKOS_ISSUER: "https://issuer.example", WORKOS_AUDIENCE: "audience", WORKOS_JWKS_URL: "https://issuer.example/jwks", MAX_REQUEST_BYTES: "1024", RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) } };
    const health = await handler(new Request("https://public.example/health"), env);
    expect(health.status).toBe(401);
    const preflight = await handler(new Request("https://public.example/v4/jobs", { method: "OPTIONS", headers: { Origin: "https://image.mk10.org", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "Authorization, Content-Type" } }), env);
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("https://image.mk10.org");
    expect(fetcher).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  });
});
