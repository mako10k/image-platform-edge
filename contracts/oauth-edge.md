# Image-platform OAuth edge contract

The normative source is `image/docs/contracts/oauth-edge.md` at the accepted image-platform
revision. This repository implements the Cloudflare Worker projection of that provider-neutral
contract for `api-staging.image.mk10.org`.

- Validate the WorkOS JWT before making an upstream request.
- Require exact issuer, audience, RS256 signature, expiry, organization, and space-separated scope.
- Require the route scope and apply rate policy to an opaque organization/subject digest.
- Preserve the caller's Authorization value exactly.
- Remove caller-controlled Modal, forwarding, host, request identity, and identity projection
  headers; inject only gateway-owned private-origin credentials and request identity.
- Reject invalid auth, insufficient scope, oversized requests, and rate limits without invoking
  the private upstream.
- Do not expose or log WorkOS tokens, claims, origin credentials, or private upstream URLs.

## 2026-11-17 API host migration increment

Owner instruction: 「では、まず公開APIのVPS切替を進めてください。既存ジョブの継続と切り戻しの確認まで含め、サブスレッドで実装・公開・検証し、監査もお願いします。」
The existing public URL, JWT, scopes, CORS, rate policy, request IDs and response semantics remain
unchanged. Only the gateway-owned outer transport changes; callers supply no new credentials.
The API repository owns the normative contract update and deployment acceptance.

With both `PRIVATE_UPSTREAM_URL` and `PRIVATE_UPSTREAM_HEADERS_JSON` absent, existing
`MODAL_UPSTREAM_URL`, `MODAL_PROXY_KEY` and `MODAL_PROXY_SECRET` continue to select Modal.
Setting both private bindings selects an HTTPS origin and a nonempty JSON object of owned
outer-authentication headers. Those headers replace caller values and are removed from responses.
They cannot replace caller Authorization, body/content negotiation, origin, idempotency, revision or
request identity headers. Partial/invalid configuration returns the existing service-unavailable
outcome without falling through to a different origin. Configuration errors and values are not logged.

The approved migration uses `X-Image-Origin-Key` / `X-Image-Origin-Secret` at the dedicated VPS
entrypoint. The transport itself has no provider-specific pair or model branch. Browser preflight
continues to terminate at Edge; authenticated health uses the same outer origin protection as other
forwarded requests. Redirects remain manual; no timeout/retry policy is introduced. Restoring the old
version/config or removing both generic bindings selects the preserved Modal transport and changes
no Job, DB or Artifact state. Secret deployment and public cutover are performed by the designated
operator, separately from local conformance evidence.
