# Private upstream transport: local implementation

Owner2026-11-17原文：「では、まず公開APIのVPS切替を進めてください。既存ジョブの継続と切り戻しの確認まで含め、サブスレッドで実装・公開・検証し、監査もお願いします。」

対応：API親task `T_API_HOST_PUBLIC_CUTOVER`（8p/6〜10h暫定）のEdge部分、[Issue1](https://github.com/mako10k/image-platform-edge/issues/1)、実施Item `1ee4af2d-9eea-4f68-80cb-d53704515a2e`。Edge task `T_PRIVATE_UPSTREAM_TRANSPORT`、新local milestone `PRIVATE_UPSTREAM_LOCAL_READY`。1pは親の内数、velocity変更・工数重複加算なし。旧done/受入/historyは維持しfinish参照だけ新増分へ前進した。batch preview/digest write/check→analyze→next後に明示時刻のstartを記録した。

実装：`src/upstream-transport.ts`へ既存Modal接続を抽出し、`src/index.ts`は共通portを呼ぶ。generic設定が無ければ旧Modalが既定。両modeのBearer/path/query/body/ID/manualredirect、caller/responseのcredential剥離、JWT拒否/scope/rate、health認証、browser preflight終端を試験した。新scope/allowlist/consumer認証要求/hold/retry/timeoutは追加していない。外側headerがcaller契約のAuthorization/body/IDを上書きする設定は不整合として既存503へ写像する。配置先host/modelの個別分岐はない。

`npm run ci`（2026-11-17 13:51 JST開始）exit0：typecheck、109tests、Wrangler deploy **dry-run**。`local-ci.log`はローカル結果であり公開成功ではない。rate120/60、namespace、WorkOS設定は変更なし。独立監査はsourceで既定Modal/generic/header契約を直接照合し必須所見0と報告、公開結果は未実施。llmthinkの根拠整理は`reasoning.think`、dsl check fatal/error/warning0。

計画候補digest `sha256:d332ffb2b48b954a3958a67799a6c3c418268a851f10a7f0cbdad7a68824b0f9`、start後plan digest `sha256:b533de837808503d1c3dba8d31d3b37e6819701efae7385dee1e945a9321d19f`。PTDAG208は旧milestoneのclosure、PTASSURE201は新taskの未sealを示す。計画チェック成功を受入/公開権限と解釈しない。

開始HEAD/remoteは `858f489a74145ed9c0cf2fd906ee05af93836f01`、branch `fix/issue-1-scope-parity`。既存video-cors README/r11 candidate/readbackと別worktreeのWIPは維持した。新source/test/docsのみ担当差分。commit/push/remoteSHA/公開versionはまだない。

次操作は指定operatorによるAPI normative契約との照合、正規secret供給、origin/Edge実配置・readback・consumer確認。JobpacketはAPI repo `docs/implementation/2026-11-17-public-api-cutover/edge-job-verification.ja.md`。旧経路で専用CPUJobを受理し、同IDをVPS/旧戻し/再VPS/API再起動後で比較する。新GPU実行0、scope不足/対象無し/cancelraceは別記。API writerとEdge writerの完了を公開成功と混同しない。

## Local lifecycle close (15:29 JST)

rootの出口確認に従い、local実装/109CI/bundle固定/配置担当引渡しの範囲で
`T_PRIVATE_UPSTREAM_TRANSPORT` をCLI preview→digest writeでdoneにした。
finish時刻は2026-11-17T15:29:52+09:00、計画最終digestは
`sha256:462dac0d85970cace6844d4d89d245cadaae0b8379728437138b2a1ed2fda023`。
check→analyze→nextは全てexit0。旧/新milestone closure（PTDAG208）、新task未seal
（PTASSURE201）、document checkの新localmilestone未宣言criterion警告（PTMAC102）は保存する。
作業時刻の間に待機/他担当作業があるため、未計測のactive_time/effortを作っていない。
local達成は公開受入や最終owner Web確認と別で、その状態はAPI側parent actual/handoffに従う。
この閉じ操作はGit/remote操作を行わず、保存担当へ差分を引き渡す。
