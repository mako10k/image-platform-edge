# image-platform-edge

Cloudflare Worker implementation of the private image-platform OAuth edge contract.

This repository is local-only until publication is separately authorized. The configured staging
hostname is `api-staging.image.mk10.org`; no Worker, DNS record, WorkOS object, Modal credential,
or deployment is created by local checks.

```sh
npm ci
npm run check
```

Deployment requires separately approved exact Cloudflare, WorkOS, Modal, DNS, secret, request,
cost, cleanup, and readback targets.

The 2026-11-17 API host migration adds optional private-origin transport settings:
`PRIVATE_UPSTREAM_URL` (HTTPS) and `PRIVATE_UPSTREAM_HEADERS_JSON` (gateway-owned headers).
Supply the JSON through the operator's secret channel; never commit credentials. With neither
setting present, the existing Modal settings remain the default. Consumer JWT, scopes, CORS and
rate policy remain unchanged. See [the contract](contracts/oauth-edge.md) and
[local implementation evidence](docs/implementation/2026-11-17-upstream-transport/README.md).
