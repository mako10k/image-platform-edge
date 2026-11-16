// R: Preserve the deployed browser CORS contract and expose public rate settings.
import { RATE_LIMIT_HEADER, RATE_WINDOW_HEADER } from "./rate-policy.js";

const origin = "https://image.mk10.org";
const methods = new Set(["GET", "POST"]);
const allowedHeaders = new Set([
  "authorization", "content-type", "idempotency-key", "accept", "x-image-contract-revision",
]);

export function withBrowserCors<E>(handler: (request: Request, env: E) => Promise<Response>) {
  return async (request: Request, env: E): Promise<Response> => {
    const caller = request.headers.get("Origin");
    if (request.method === "OPTIONS" && caller !== null) {
      const method = request.headers.get("Access-Control-Request-Method") ?? "";
      const headers = (request.headers.get("Access-Control-Request-Headers") ?? "")
        .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
      if (caller !== origin || !methods.has(method) || headers.some(name => !allowedHeaders.has(name))) {
        return new Response(null, { status: 403, headers: {
          Vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
          "Cache-Control": "no-store",
        } });
      }
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key, Accept, X-Image-Contract-Revision",
        Vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
        "Cache-Control": "no-store",
      } });
    }
    const response = await handler(request, env);
    const headers = new Headers(response.headers);
    for (const name of [...headers.keys()]) {
      if (name.startsWith("access-control-")) headers.delete(name);
    }
    const vary = headers.get("Vary");
    if (!vary?.split(",").some(value => value.trim().toLowerCase() === "origin")) {
      headers.set("Vary", vary ? `${vary}, Origin` : "Origin");
    }
    if (caller === origin && methods.has(request.method)) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Expose-Headers", [
        "X-Request-ID", "Retry-After", "WWW-Authenticate", "Location", "Idempotent-Replay",
        RATE_LIMIT_HEADER, RATE_WINDOW_HEADER,
      ].join(", "));
    }
    return new Response(response.body, {
      status: response.status, statusText: response.statusText, headers,
    });
  };
}
