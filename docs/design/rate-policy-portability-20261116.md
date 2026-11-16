# Rate policy portability implementation

The owner's conditional authorization and expected behavior are recorded in
`../../contracts/rate-policy.md`. Root's frozen parent request is
`/home/katsumata-m/.codex/worktrees/semantic-quality-20261112/image/docs/implementation/2026-11-16-rate-portability-recovery/parent/request.json`.
The original `/tmp/image-rate-portability-20261116/request.json` was lost during the WSL interruption;
the durable parent explicitly records that reconstruction. This design does not authorize extra effects.

## Ownership and dependency direction

- `rate-policy.json`: provider-neutral configuration, initially 120/60 seconds.
- `src/rate-policy.ts`: rate identity and public notification semantics plus the admission port;
  no Cloudflare runtime or configuration dependency.
- `src/cloudflare-rate-limit.ts`: the current binding decision mapped to that port.
- `scripts/project-rate-policy.mjs`: provider-specific static binding projection. Cloudflare
  permits 10/60-second periods; that constraint is kept outside the portable public contract.
- `src/index.ts`: existing auth/private upstream behavior and assembly of the current adapter.
  `createGatewayWithRateAdmission` receives the port and configured policy, with no Cloudflare
  binding in its environment; the existing `createGateway` supplies the Cloudflare adapter and snapshot.
- `src/cors.ts`: deployed browser contract, extended only to expose the configured rate pair.

This is separation of the rate boundary, not a claim that authentication/private upstream
transport or an alternative provider's counter is already portable or implemented.

## Ordinary build and deployment

The complete RATE_LIMITER binding remains in `wrangler.jsonc`. Existing `npm run check`,
`npm run build`, `npm run ci`, and direct `wrangler deploy --dry-run` / `wrangler deploy`
remain available. Standard npm precheck/prebuild projects the JSON into that binding.
`npm run rate:generate` also regenerates the projection after editing the JSON. The October 2
accepted local drift-check covered npm check/build; it did not establish acceptance of a new
raw-Wrangler custom-build refusal. That draft hook was removed before any deployment.
Wrangler loads its static binding before custom builds. Its custom-build step therefore compiles
only that assembled config's notification metadata to `src/cloudflare-rate-settings.generated.ts`;
it does not change the binding or reject a source-policy difference. The Cloudflare adapter
supplies that metadata through the common `RatePolicy` type. The generated module is a build
artifact, not another editable policy source.

Editing `rate-policy.json` and then running normal npm check/build assembles the new configuration.
Running raw Wrangler without that assembly deploys the last assembled configuration and matching
notification, even if the policy source was subsequently edited. It does not claim that an
unbuilt source-policy change is already applied. No new deployment wrapper, runtime gate,
permission, quota, required environment variable or configuration service is introduced.

## Published source recovery and pre-existing work

The reused checkout is `fix/issue-1-scope-parity`, HEAD
`e0698f1dd95e240eb4da5e6e5951d79aa4ecac97`, matching the remote default at the initial read.
That checkout lacked the native V4 source already deployed. The existing repository commit
`bcf44e8bc863a1a40af991cfa01e84b2c33c5cc6` supplies the V4 dispatch/request-identity source.
The CORS TypeScript is recovered against the observed running version
`854e3d9c-2f54-4409-8eab-75b9bea88a0d`, including revision request headers and exposure of
Location/Idempotent-Replay. Recovery preserves current behavior before adding rate notification.

The three pre-existing deployment-document changes in this checkout are excluded from this
work. All October 2 CORS/rate-notification/plan WIP in the separate
`codex/oauth-edge-v4-alignment` worktree remains untouched. Historical local-ready and deployed
records remain distinct; no merge or past acceptance rewrite is performed.

## Verification and operational scope

Checks exercise the ordinary gateway with V1/native V4 auth, payload/query/header forwarding,
application-owned V4 request IDs, rejected requests, current CORS preflight, public rate settings,
the real binding projection, TypeScript, and standard Wrangler dry-run. The pure notification
contract is exercised with a non-Cloudflare period; this is a contract test, not a second backend.

After a fixed audited candidate, the separately recorded authorized publication retains the
same Worker, routes, secrets, private origin, namespace and runtime configuration; only its
code and configured 120/60 rate policy change. Readback checks exact deployed code/settings,
browser-readable headers and the existing Web consumer with a few authenticated GETs.
It creates no Job, GPU invocation, database write, OAuth change or load test. Existing 1/3 Web
burst allocation is retained; 120/minute is not a measured safe maximum for all actors/workloads.
