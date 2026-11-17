// R: Forward validated gateway requests through the existing private upstream transport contract.

export interface PrivateUpstream {
  readonly url: URL;
  readonly ownedHeaders: Readonly<Record<string, string>>;
}

export interface PrivateUpstreamEnvironment {
  PRIVATE_UPSTREAM_URL?: string;
  PRIVATE_UPSTREAM_HEADERS_JSON?: string;
  MODAL_UPSTREAM_URL?: string;
  MODAL_PROXY_KEY?: string;
  MODAL_PROXY_SECRET?: string;
}

export type UpstreamResolver<E> = (env: E) => PrivateUpstream;

const PRIVATE_REQUEST_HEADERS = [
  "cf-connecting-ip",
  "host",
  "modal-key",
  "modal-secret",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-principal-id",
  "x-request-id",
  "x-tenant-id",
] as const;

const PRIVATE_RESPONSE_HEADERS = [
  "modal-key",
  "modal-secret",
  "server",
  "x-modal-*",
] as const;

export function modalPrivateUpstream(env: PrivateUpstreamEnvironment): PrivateUpstream {
  if (typeof env.MODAL_UPSTREAM_URL !== "string" || typeof env.MODAL_PROXY_KEY !== "string" ||
      typeof env.MODAL_PROXY_SECRET !== "string") {
    throw new Error("invalid private upstream configuration");
  }
  const url = new URL(env.MODAL_UPSTREAM_URL);
  if (url.protocol !== "https:" || env.MODAL_PROXY_KEY === "" || env.MODAL_PROXY_SECRET === "") {
    throw new Error("invalid private upstream configuration");
  }
  return {
    url,
    ownedHeaders: { "Modal-Key": env.MODAL_PROXY_KEY, "Modal-Secret": env.MODAL_PROXY_SECRET },
  };
}

// These headers belong to the caller-visible contract, rather than outer origin authentication.
const PUBLIC_CONTRACT_HEADERS = new Set([
  "authorization", "host", "content-length", "content-type", "accept", "origin",
  "idempotency-key", "x-image-contract-revision", "x-request-id",
]);

export function configuredPrivateUpstream(env: PrivateUpstreamEnvironment): PrivateUpstream {
  if (env.PRIVATE_UPSTREAM_URL === undefined && env.PRIVATE_UPSTREAM_HEADERS_JSON === undefined) {
    return modalPrivateUpstream(env);
  }
  if (typeof env.PRIVATE_UPSTREAM_URL !== "string" ||
      typeof env.PRIVATE_UPSTREAM_HEADERS_JSON !== "string") {
    throw new Error("invalid private upstream configuration");
  }
  const url = new URL(env.PRIVATE_UPSTREAM_URL);
  const value: unknown = JSON.parse(env.PRIVATE_UPSTREAM_HEADERS_JSON);
  if (url.protocol !== "https:" || typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("invalid private upstream configuration");
  }
  const headers = new Headers();
  for (const [name, secret] of Object.entries(value)) {
    if (typeof secret !== "string" || secret === "" || PUBLIC_CONTRACT_HEADERS.has(name.toLowerCase())) {
      throw new Error("invalid private upstream configuration");
    }
    headers.set(name, secret);
  }
  if ([...headers].length === 0) throw new Error("invalid private upstream configuration");
  return { url, ownedHeaders: Object.fromEntries(headers) };
}

export async function forwardPrivateUpstream(
  request: Request,
  body: ArrayBuffer | undefined,
  upstream: PrivateUpstream,
  authorization: string,
  requestId: string,
): Promise<Response> {
  const publicUrl = new URL(request.url);
  const applicationOwnsRequestId =
    publicUrl.pathname === "/v4" || publicUrl.pathname.startsWith("/v4/");
  const upstreamUrl = new URL(upstream.url);
  upstreamUrl.pathname = publicUrl.pathname;
  upstreamUrl.search = publicUrl.search;
  const headers = new Headers(request.headers);
  for (const name of PRIVATE_REQUEST_HEADERS) headers.delete(name);
  for (const name of Object.keys(upstream.ownedHeaders)) headers.delete(name);
  for (const [name, value] of Object.entries(upstream.ownedHeaders)) headers.set(name, value);
  headers.set("Authorization", authorization);
  if (!applicationOwnsRequestId) headers.set("X-Request-ID", requestId);

  const response = await fetch(
    new Request(upstreamUrl, {
      method: request.method,
      headers,
      ...(body === undefined ? {} : { body }),
      redirect: "manual",
    }),
  );
  const responseHeaders = new Headers(response.headers);
  for (const name of PRIVATE_RESPONSE_HEADERS) {
    if (name.endsWith("*")) {
      const prefix = name.slice(0, -1);
      const matching: string[] = [];
      responseHeaders.forEach((_value, headerName) => {
        if (headerName.startsWith(prefix)) matching.push(headerName);
      });
      for (const headerName of matching) responseHeaders.delete(headerName);
    } else {
      responseHeaders.delete(name);
    }
  }
  for (const name of Object.keys(upstream.ownedHeaders)) responseHeaders.delete(name);
  if (!applicationOwnsRequestId) responseHeaders.set("X-Request-ID", requestId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}
