# Public rate policy

The owner's 2026-11-16 instruction is: 「APIの応答短縮とレート制限を緩和したいです。
コールドスタートは時間がかかってもよいです。」 The implementation/publication proposal
was authorized conditionally: 「インフラ非依存化をすすめるためのポータビリティ実装のためというのであれば許可。」

`rate-policy.json` owns provider-independent configured request count and window duration.
Version 1 is `{schema_version: 1, limit: <positive integer>, window_seconds: <positive integer>}`.
Its initial configuration is 120 requests per 60 seconds. The opaque organization/subject
identity and existing admission point remain unchanged.

The gateway declares its configured settings on produced application and edge rejection
responses using `X-Image-Rate-Limit` and `X-Image-Rate-Window-Seconds`. Both are positive decimal
integers. Gateway-owned values replace upstream values. They describe configuration, not a
remaining balance, reset time, enforcement algorithm, global quota, or throughput guarantee.
Browser preflights retain their existing behavior and do not consume the request quota.

The existing browser origin receives these headers through `Access-Control-Expose-Headers`,
alongside the existing request identity, Retry-After, authentication challenge, Location and
Idempotent-Replay headers. The Web consumer uses this pair through its existing generic rate
coordinator; it does not need a Cloudflare binding name or namespace.

The provider adapter implements `RateAdmission.admit(opaqueKey)`. The current adapter delegates
to the existing Cloudflare binding and maps its decision without another quota, identity,
permission, or refusal rule. Its static deployment binding is projected from the same JSON.
Cloudflare's supported periods and per-location/eventually consistent enforcement remain
adapter behavior; another provider's counter/backend is outside this implementation.

Existing auth, scope, size, upstream transport, error status and native V4 request identity
ownership remain governed by `oauth-edge.md`. This change does not modify GPU execution,
internal persistence limits, database ownership, OAuth registration or cold-start configuration.
