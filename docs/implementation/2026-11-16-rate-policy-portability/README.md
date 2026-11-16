# Portable rate policy — 2026-11-16

Owner request: 「APIの応答短縮とレート制限を緩和したいです。コールドスタートは時間がかかってもよいです。」
Conditional authorization: 「インフラ非依存化をすすめるためのポータビリティ実装のためというのであれば許可。」
The current durable parent is in the API repository at
`docs/implementation/2026-11-16-rate-portability-recovery/parent/request.json`.
Its reconstruction after the WSL interruption is explicit; the original `/tmp` bytes were lost.

The provider-neutral JSON policy and notification/admission contract are implemented. The existing
Cloudflare adapter consumes the same assembled configuration. Normal npm check/build assembles
source policy; raw Wrangler compiles the last assembled snapshot without a new refusal or wrapper.
The policy is initially 120/60 seconds; GPU/DB/auth limits and the existing organization/subject key
remain unchanged. Another provider's counter and full infrastructure migration are outside this work.

New post-recovery evidence: `ci-recovery-03.log` has 95 passing tests, TypeScript and standard
Wrangler dry-run (120/60). The projection case runs the actual compiled default.fetch entrypoint
with a local JWT/JWKS transport, first raw snapshot and then ordinary npm policy assembly.
`baseline-comparison.json` compares ten local vectors against the actual published module and
finds equivalent auth, V1/V4 transfer, identity and CORS behavior except the authorized rate headers.
Its upstream 202s are test doubles, not live Job/health results. No further product tests are pending.

`ci-recovery-01.log` and `ci-recovery-02.log` retain the failed fixture attempts. The first explanation
that Wrangler removed named exports was wrong: the bundle retains them. Vite treats the `?raw`
query as an asset text import (`vite/dist/node/chunks/config.js`, rawRE/load branch). The fixture
now uses a non-special query and the actual default.fetch entrypoint; product exports were not added.
The previously reported 90-test result was before the interruption and its temporary log was lost;
it is not presented as new evidence.

`baseline-cloudflare.json` observed at 14:04 JST confirms version854e at100%, rate30/60 and
module SHA cdfd436be769c67e15cc7d31b0b1a58b0b97ef40736318c8447838986957f9c9.
Publication is pending at this local checkpoint. The candidate is `candidate-index.js`, with
source inputs fixed by SealGraph `source-manifest.json` (17 explicit paths).

The pre-existing deployment-document WIP (three paths) and the separate Oct2 worktree WIP are
excluded. `preserved-wip-recovery.json` fixes the restart boundary; the original temporary WIP
manifest is lost, so this is not claimed to reconstruct its bytes. API/Web plans are not edited here.

Release scope: one same-Worker code/rate-binding upload, existing settings/secret bindings retained;
one baseline restoration only for a confirmed malfunction. Parent readiness is checked before write.
No API/Modal deploy, GPU call, Job, DB write, OAuth change, route/DNS write or load test is included.
Actual browser header visibility and existing Web consumer application remain post-publication work.
Ordinary warm latency percentiles and throughput are unmeasured; the current work removes no cold-start
allowance and makes no general response-time guarantee.
