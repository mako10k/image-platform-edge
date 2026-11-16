// R: Define provider-independent rate policy, identity, and public setting notification.

export interface RatePolicy {
  readonly schema_version: number;
  readonly limit: number;
  readonly window_seconds: number;
}

export interface RateAdmission {
  admit(key: string): Promise<boolean>;
}

export const RATE_LIMIT_HEADER = "X-Image-Rate-Limit";
export const RATE_WINDOW_HEADER = "X-Image-Rate-Window-Seconds";

export async function rateIdentityKey(identity: {
  organizationId: string;
  subject: string;
}): Promise<string> {
  const bytes = new TextEncoder().encode(`${identity.organizationId}\0${identity.subject}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

export function withRateNotification<E>(
  handler: (request: Request, env: E) => Promise<Response>,
  configuredPolicy: Readonly<RatePolicy>,
): (request: Request, env: E) => Promise<Response> {
  return async (request, env) => {
    const response = await handler(request, env);
    const headers = new Headers(response.headers);
    headers.set(RATE_LIMIT_HEADER, String(configuredPolicy.limit));
    headers.set(RATE_WINDOW_HEADER, String(configuredPolicy.window_seconds));
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
}
