# Changelog

## 0.8.15 - 2026-12-31

- Refresh the capability snapshot to `command-code@1.100.4`. Kimi K3.2 Flash and HY4.1 Flash gain image input and selectable reasoning levels. Remove the retired Kimi K2.6 image capability. Endpoint routing is unchanged. ([#262](https://github.com/patlux/pi-commandcode-provider/pull/262))
- Reverify display pricing for all 119 advertised models and update the published rates for DeepSeek V4.1 Flash UltraFast ($1.20 input, $4.80 output, $0.024 cache read) and Gemini 4 Argon and Carbon ($4 input, $20 output, $0.20 cache read each), per million tokens. These estimates do not change what Command Code bills. ([#207](https://github.com/patlux/pi-commandcode-provider/issues/207), [#262](https://github.com/patlux/pi-commandcode-provider/pull/262))

### Contributors

- @pierreraby — synced the CLI catalog, verified pricing, updated the regression tests, and prepared the release.

## 0.8.14 - 2026-12-28

- Add display pricing for Kimi K3.2 Flash (`moonshotai/Kimi-K3.2-Flash`): $0.30 input, $1.20 output, $0.006 cache read, and $0.30 cache write per million tokens. Kimi K3.2 Flash is discoverable through the live Provider API, but the `command-code@1.100.3` capability snapshot does not yet list it, so the provider registers it as text-only without reasoning controls. ([#260](https://github.com/patlux/pi-commandcode-provider/pull/260))
- Lower the displayed rates for DeepSeek V4.1 Flash UltraFast to $0.375 input, $1.50 output, and $0.0075 cache read per million tokens. Remove the retired Kimi K2.6 pricing entry and reverify display prices for all 119 advertised models. These estimates do not change what Command Code bills. ([#260](https://github.com/patlux/pi-commandcode-provider/pull/260))

### Contributors

- @sandexzx — implemented the pricing update and refreshed the regression fixtures and tests in [#260](https://github.com/patlux/pi-commandcode-provider/pull/260).
- @pierreraby — independently verified the catalog and pricing, ran the compatibility tests, and prepared the release.

## 0.8.13 - 2026-12-24

- Refresh the capability snapshot to `command-code@1.100.3`. Claude Sonnet 5.6, Claude Opus 5.6, and SubQ Savant 1.5 gain image input and selectable reasoning levels. The CLI no longer lists selectable reasoning levels for Ergo 1.0. ([#258](https://github.com/patlux/pi-commandcode-provider/pull/258))
- Add reviewed HY4.1 Flash display pricing ($0.07 input, $0.281 output, and $0.003 cache read per million tokens; no separate cache-write rate is published). Restore zero display pricing for the renewed Crux Alpha free preview through January 5, 2027 at 00:00 UTC and reverify display prices for all 119 advertised models. Estimates do not change what Command Code bills. ([#258](https://github.com/patlux/pi-commandcode-provider/pull/258))

### Contributors

- @pierreraby — verified the catalog and pricing changes, updated regression tests, and prepared the release.

## 0.8.12 - 2026-12-22

- Refresh the capability snapshot to `command-code@1.100.1`, carrying the automated catalog update from [#256](https://github.com/patlux/pi-commandcode-provider/pull/256). Gemini Helium now advertises image input and selectable reasoning levels in Pi and Oh My Pi. Endpoint routing is unchanged.
- Add reviewed display prices for Gemini Helium, Claude Sonnet 5.6, Claude Opus 5.6, and SubQ Savant 1.5. The three December 22 arrivals are discoverable from the live Provider API; their image and reasoning capabilities still use conservative defaults until the official CLI catalog lists them. Estimates do not change what Command Code bills.
- Remove Crux Alpha free preview pricing after its December 22 cutoff and removal from the Provider API. Reverify display pricing for all 117 advertised models.

## 0.8.11 - 2026-12-18

- Send `CommandCode-Session-Id` on Provider API Chat Completions, Responses and Messages requests. Keep the active conversation ID through compaction and use a temporary ID for early calls from sibling extensions when no other usable ID is available. Command Code requires the header for GOAT, Pro and Max accounts starting December 23 at 00:00 UTC. ([#252](https://github.com/patlux/pi-commandcode-provider/issues/252), [#253](https://github.com/patlux/pi-commandcode-provider/pull/253))
- Refresh capability metadata to `command-code@1.100.0`. Mistral 5 Flash and Nano gain image input and reasoning controls. Remove the delisted Muse Spark 1.2 and 1.3 contributor variants from the capability and pricing snapshots. ([#254](https://github.com/patlux/pi-commandcode-provider/pull/254))
- Remove the expired SubQ Savant 1.4 free tier; paid rates are unchanged. Track the Crux Alpha free preview cutoff of December 22 at 00:00 UTC. Add the published Mistral 5 Flash and Nano rates and reverify display pricing for all 114 advertised models. ([#254](https://github.com/patlux/pi-commandcode-provider/pull/254))
- Update the compatibility smoke test for the Oh My Pi 19 model-list display name. ([#251](https://github.com/patlux/pi-commandcode-provider/pull/251), [#254](https://github.com/patlux/pi-commandcode-provider/pull/254))

### Contributors

- @HerbertGao — implemented the Provider API session ID support and startup regression tests in [#253](https://github.com/patlux/pi-commandcode-provider/pull/253).
- @sandexzx — contributed the Oh My Pi model-list test fix in [#251](https://github.com/patlux/pi-commandcode-provider/pull/251), carried forward in [#254](https://github.com/patlux/pi-commandcode-provider/pull/254).

## 0.8.10 - 2026-12-15

- Refresh the capability snapshot to `command-code@1.96.2`. Crux Alpha gains image input, reasoning and selectable efforts. MiMo V2.6 Flash, Pro and Pro UltraSpeed gain reasoning controls. Flint 1.1 replaces Flint 1.0; MiniMax M4, SubQ Savant 1.4 and Inkling 2 Small also gain image and reasoning metadata. GPT-6.3 Astra, Muse Ember 1.1 and the SubQ Savant free variant gain image input and reasoning controls. Endpoint routing is unchanged. ([#240](https://github.com/patlux/pi-commandcode-provider/pull/240), [#241](https://github.com/patlux/pi-commandcode-provider/pull/241), [#245](https://github.com/patlux/pi-commandcode-provider/pull/245), [#247](https://github.com/patlux/pi-commandcode-provider/pull/247))
- Refresh display pricing for the 115 advertised models. Add GPT-6.3 Astra (including its 272K input tier), Muse Ember 1.1, and the Crux Alpha preview. Update DeepSeek V4.1 Flash UltraFast to the lower published rate. Keep the paid rate for SubQ Savant 1.4 and restore its free variant until the published cutoff of December 17 at 08:00 UTC. Remove the expired Muse Ember free variant and the retired Tinsel Alpha pricing entry. Tracked promotions now use their exact UTC cutoff.
- Ergo 1.0 keeps its last published cache-write estimate pending confirmation; the pricing report distinguishes that omission from an explicit zero. ([#240](https://github.com/patlux/pi-commandcode-provider/pull/240))

### Contributors

- @sandexzx — contributed the initial 1.96.1 catalogue and pricing update in [#243](https://github.com/patlux/pi-commandcode-provider/pull/243), carried forward in [#245](https://github.com/patlux/pi-commandcode-provider/pull/245).
- @pierreraby — verified the catalogue and pricing changes, added regression tests, and prepared the release.

## 0.8.9 - 2026-12-03

- Refresh the capability snapshot to `command-code@1.94.0`. GLM-5.4 gains image input and reasoning controls, Ergo 1.0 gains reasoning controls, and both gain explicit output limits. Step 5 replaces Step 5 Preview. Endpoint routing is unchanged. ([#236](https://github.com/patlux/pi-commandcode-provider/pull/236), [#238](https://github.com/patlux/pi-commandcode-provider/pull/238))
- Add verified display pricing for Ergo 1.0, Step 5, GLM-5.4, and MiniMax M4. The pricing snapshot covers all 108 models advertised at verification. ([#236](https://github.com/patlux/pi-commandcode-provider/pull/236), [#237](https://github.com/patlux/pi-commandcode-provider/pull/237), [#238](https://github.com/patlux/pi-commandcode-provider/pull/238))
- Clarify that costs shown in Pi are estimates based on public rates. Check Command Code Studio for the amount actually charged.

### Contributors

- @pierreraby — verified catalog metadata and pricing, updated the documentation, and prepared this release.

## 0.8.8 - 2026-11-28

- Explain `403 MODEL_NOT_IN_PLAN` as a refusal for the selected model on the current subscription, not a sign-in failure. The model picker is unchanged; the public catalog does not describe per-account access. ([#233](https://github.com/patlux/pi-commandcode-provider/issues/233), [#234](https://github.com/patlux/pi-commandcode-provider/pull/234))
- Refresh the capability snapshot to `command-code@1.93.5`. Gemini 4 Neon and Inkling 2 Mini gain image input, reasoning and selectable efforts. Add Inkling 2 Mini display pricing ($0.075 input / $0.30 output / $0.015 cache read per million tokens, no published cache-write rate) and remove pricing and capabilities for the retired Inkling 2 Small free model. The Provider API still advertises 105 models; other prices and endpoint routing rules are unchanged. ([#231](https://github.com/patlux/pi-commandcode-provider/pull/231), [#232](https://github.com/patlux/pi-commandcode-provider/pull/232))
- Keep the Oh My Pi compatibility test working with current CLI versions that reject `--no-tools` when loading extensions. There is no runtime change for this test fix. ([#232](https://github.com/patlux/pi-commandcode-provider/pull/232))

### Contributors

- @JaimeGonzalezVallejo — reported the model-specific plan refusal and supplied comparative request results. ([#233](https://github.com/patlux/pi-commandcode-provider/issues/233))
- @pierreraby — verified catalog and pricing changes, implemented the diagnostic and tests, and prepared this release.

## 0.8.7 - 2026-11-20

- On Pi, use `/commandcode-zdr on` or `/commandcode-zdr off` to change the zero-data-retention opt-in for the next request and persist it in the agent directory's `settings.json`. Project settings cannot override this global setting. `/commandcode-zdr` shows the effective state, which is also included in status and diagnostics; the quota command uses the current opt-in. `CMD_ZDR=1` and its legacy alias `COMMANDCODE_ZDR=1` still take precedence and remain the only opt-in on Oh My Pi. ZDR stays off by default. ([#227](https://github.com/patlux/pi-commandcode-provider/pull/227))
- Refresh the capability snapshot to `command-code@1.91.1` ([#228](https://github.com/patlux/pi-commandcode-provider/pull/228)) and verify pricing for all 105 advertised models. Add reviewed display pricing for `gpt-6.2-astra` and `gpt-6.2-sol` (including their 272K input tiers), `google/gemini-4-neon`, and `tencent/hy4`. Existing prices and routing defaults are unchanged.

### Contributors

- @Trex-Hub — implemented persistent ZDR controls and added host and settings regression coverage ([#227](https://github.com/patlux/pi-commandcode-provider/pull/227)).
- @pierreraby — reviewed ZDR on both hosts, verified the new model prices, and prepared this release ([#227](https://github.com/patlux/pi-commandcode-provider/pull/227), [#228](https://github.com/patlux/pi-commandcode-provider/pull/228)).

## 0.8.6 - 2026-11-17

- Show the `zai-org/GLM-5.3` thinking that the Provider API returns only as plaintext `encrypted_content` on the completed reasoning item. The model streams no reasoning delta, and the host keeps that field solely as a replay signature, so the chain of thought arrived and was never displayed. The Responses stream adapter now turns that content into reasoning text for this model only, and skips it when the item already carries a canonical summary or streamed deltas. Other models keep the field invisible because it holds real ciphertext there. ([#221](https://github.com/patlux/pi-commandcode-provider/issues/221), [#225](https://github.com/patlux/pi-commandcode-provider/pull/225))

### Contributors

- @ThomasByr — reported the missing `zai-org/GLM-5.3` thinking with a clear reproduction ([#221](https://github.com/patlux/pi-commandcode-provider/issues/221)).
- @pierreraby — isolated the wire behaviour with bounded live captures, added the per-model stream repair with regression tests ([#225](https://github.com/patlux/pi-commandcode-provider/pull/225)), and prepared this release.

## 0.8.5 - 2026-11-17

- Add reviewed display pricing for the two Provider API additions: `Qwen/Qwen4-Max` at $1.50 input / $4.50 output / $0.075 cache read / $1.875 cache write per million tokens, and `tencent/hy4-flash` at $0.07 / $0.281 / $0.003 with no cache-write charge. Both values come from the official pricing page rows `qwen-4-max` and `tencent/hy4-flash`, publish no long-context tier, and carry no promotion. ([#220](https://github.com/patlux/pi-commandcode-provider/pull/220))
- Refresh the capability snapshot to `command-code@1.89.2`: advertise image input, reasoning and selectable efforts for `Qwen/Qwen4-Max` (`off`, `low`, `high`, `xhigh`) and `tencent/hy4-flash` (`off`, `high`). Add text-only reasoning for `recursive/flint-v1.0:free`, with no selectable effort metadata. All three retain the default 65,536-token output limit, capped by context size, and use Responses when advertised by the API. Add Flint's reviewed zero display prices while its undated free tier lasts, and refresh the 101-model API and pricing snapshots to 2026-11-17. No model left the API; existing prices, endpoint routing rules and model-specific output limits are unchanged. ([#223](https://github.com/patlux/pi-commandcode-provider/pull/223))
- Pin the GitHub Actions used by the catalog maintenance and memory-benchmark workflows to immutable commit SHAs. The version comments stay in place, and no trigger, permission, input or script changes. ([#222](https://github.com/patlux/pi-commandcode-provider/pull/222))

### Contributors

- @sandexzx — refreshed the reviewed pricing snapshot for `Qwen/Qwen4-Max` and `tencent/hy4-flash` ([#220](https://github.com/patlux/pi-commandcode-provider/pull/220)).
- @pierreraby — refreshed the capability catalog and Flint pricing with regression tests ([#223](https://github.com/patlux/pi-commandcode-provider/pull/223)), pinned the maintenance workflow actions ([#222](https://github.com/patlux/pi-commandcode-provider/pull/222)), and prepared this release.

## 0.8.4 - 2026-11-15

- Stop handing revoked or rotated API keys back on refresh. `refreshToken` used to return the stored key unchanged with a new ten-year expiry. On Oh My Pi, that let OMP keep selecting a dead `/login` credential over a valid one, and every request failed with `401 Invalid 'Authorization' header or token`. Refresh now checks the key against `whoami` first, and a `401` there fails the refresh with the message `401 invalid_token`. OMP forces a refresh after a `401`; when the refresh fails with that message, it signs the credential out and uses the next stored one. A network error or 5xx response from `whoami` fails the refresh with its own error, which OMP treats as temporary and does not sign out. pi refreshes only on expiry, so it runs the new check only then. ([#217](https://github.com/patlux/pi-commandcode-provider/pull/217))
- Refresh the capability snapshot to `command-code@1.89.1`: advertise image input, reasoning and selectable efforts for `claude-fable-5-2`, `google/gemini-4-carbon`, `meta/muse-ember` and `thinkingmachines/inkling-2-small:free`; raise Inkling 2 Small's output limit to 131,072 tokens; drop stale capability metadata for the retired `reflection/beam:free` and `stealth/crouton-alpha`. Public pricing checks pass for all 98 advertised models; prices and endpoint routing are unchanged. ([#218](https://github.com/patlux/pi-commandcode-provider/pull/218))

### Contributors

- @mrshu — reported and fixed revoked-key refresh handling on Oh My Pi, preserved the host cancellation contract, and added regression tests ([#217](https://github.com/patlux/pi-commandcode-provider/pull/217)).
- @pierreraby — reviewed and validated the OAuth fix, refreshed the capability catalog with regression tests ([#218](https://github.com/patlux/pi-commandcode-provider/pull/218)), and prepared this release.

## 0.8.3 - 2026-11-13

- Tag the Responses `system`/`developer` and `user` items with the item-level `type: "message"` the Provider API adapter requires for `zai-org/GLM-5.3`, which answered `400 invalid_request: input item is missing type` on the first turn. The rewrite is limited to the models known to need the verbose form, so every other model keeps the exact body the host sends. ([#214](https://github.com/patlux/pi-commandcode-provider/issues/214), [#215](https://github.com/patlux/pi-commandcode-provider/pull/215))
- Drop the inert `reasoning` block pi sends when thinking is off for `zai-org/GLM-5.3` and `mistral/mistral-large-4`, which reject `effort: "none"` with `unsupported output_config.effort` and `reasoning_effort none is not supported for this model`. Omitting the field succeeds; declaring `off: null` would clamp to the lowest allowed level and silently force reasoning on. The repair table is per-model and evidence-driven, so no other model's request body changes. ([#214](https://github.com/patlux/pi-commandcode-provider/issues/214), [#215](https://github.com/patlux/pi-commandcode-provider/pull/215))
- Add the live Provider API addition `thinkingmachines/inkling-2-small:free` to the reviewed pricing snapshot at zero cost, free while the free tier lasts with no fixed expiry published, and refresh the 98-model API and pricing snapshots to 2026-11-13. The model is already usable through the live `/provider/v1/models` response with a zero estimate and an unknown-price warning; static capability metadata stays at `command-code@1.88.5`, so it remains text-only without reasoning or effort flags until upstream ships it. ([#213](https://github.com/patlux/pi-commandcode-provider/pull/213))

### Contributors

- @ThomasByr — reported the `zai-org/GLM-5.3` failures on the Responses endpoint with a minimal reproduction ([#214](https://github.com/patlux/pi-commandcode-provider/issues/214)).
- @sandexzx — refreshed the reviewed pricing snapshot for `thinkingmachines/inkling-2-small:free` ([#213](https://github.com/patlux/pi-commandcode-provider/pull/213)).
- @pierreraby — isolated and proved both wire causes against the live Provider API, swept all 74 `/responses` models to bound the blast radius, implemented the per-model repair table with tests, and prepared this release.

## 0.8.2 - 2026-11-11

- Price the November Provider API additions per million tokens: `claude-fable-5-2` at $8.00 input / $40.00 output / $0.20 cache read / $10.00 cache write, `google/gemini-4-carbon` at $2.00 / $10.00 / $0.10 with no cache-write charge, and `meta/muse-ember` at $0.10 / $0.50 / $0.004 with no cache-write charge. Remove the retired `stealth/crouton-alpha` and `reflection/beam:free` zero prices, and refresh the 97-model API and pricing snapshots to 2026-11-11. The new models were already usable through the live `/provider/v1/models` response with a zero estimate and an unknown-price warning; static capability metadata stays at `command-code@1.88.5`, so they remain text-only without reasoning or effort flags until upstream ships them. ([#211](https://github.com/patlux/pi-commandcode-provider/pull/211))
- The daily catalog workflow passes its pricing gate again on the same 97-model snapshot, which closes the reopened maintenance incident [#207](https://github.com/patlux/pi-commandcode-provider/issues/207) on the next successful scheduled run.

## 0.8.1 - 2026-11-09

- Refresh the capability snapshot to `command-code@1.88.5`: advertise image input, reasoning and selectable efforts (`off`/`low`/`high`/`max`) for `deepseek/deepseek-v4.1-flash-ultrafast`, and drop the retired `poolside/laguna-s-2.1-free` reasoning flag, effort defaults and 32,768-token output limit. Add reviewed display pricing for the ultrafast model at $2.40 input / $9.60 output / $0.048 cache read per million tokens, with no cache-write charge and a single published rate, and remove the retired free `poolside/laguna-s-2.1-free` price entry. Refresh the 96-model API and pricing snapshots to 2026-11-09. Endpoint routing defaults are unchanged. ([#209](https://github.com/patlux/pi-commandcode-provider/pull/209))
- The Provider API already lists new models without a package release, because the model list comes from the live `/provider/v1/models` response. Until this release the ultrafast model appeared there with a zero cost estimate, an unknown-price warning, text-only input, no reasoning flag and no effort levels; this update supplies the reviewed values. Models without a published output limit keep the shared 65,536-token default, capped by the context window.

## 0.8.0 - 2026-11-05

### Breaking changes and migration

- Require documented Provider API access for inference, carrying [#164](https://github.com/patlux/pi-commandcode-provider/pull/164) by @patlux. `403 upgrade_required` stops without any internal `/alpha/generate` retry. Go users must use the official CLI within its supported plan or an account with Provider API entitlement; GOAT, Pro and Max retain their entitled API access. This deliberately supersedes the fallback hardened in #154 and the subsequent generate-specific fixes. Remove the retired client, serializers and Go live profile from the package; preserve credentials, sessions, endpoint choices and native host gates. Read-only quota/account endpoints remain an explicit exception, not an entitlement bypass. Retry after an entitlement change; sign in again only if changing accounts.
- The Provider-only policy was integrated through [#203](https://github.com/patlux/pi-commandcode-provider/pull/203). Generate-only behavior, including the `COMMANDCODE_TASTE_LEARNING` opt-in, no longer applies. Native hosts own inference serialization, timeout and retry behavior; the extension no longer implements a generate retry loop. Updating does not delete or migrate credentials, sessions or persisted endpoint choices. A successful login or quota request is not evidence of API entitlement.

### Improvements and fixes

- Add `/commandcode-endpoint <model-id> auto|responses|chat-completions` for persistent per-model Provider API routing, carried forward from [#158](https://github.com/patlux/pi-commandcode-provider/pull/158) by @patlux. Choices survive refresh/restart and appear in status/diagnostics. Malformed routing files fall back to catalog routing with a visible warning; explicit command repair preserves their previous contents in a private backup. Wire changes replace stale compatibility flags rather than merging them, while same-wire host/user settings and Oh My Pi reasoning replay are preserved. The global routing default is unchanged; no automatic retries or mid-stream switching are added. Inference entitlement follows the breaking change above.

- Preserve Chat Completions reasoning history on Oh My Pi; previous reasoning was dropped from follow-up requests. Carries the fix and real-host protocol contracts from [#162](https://github.com/patlux/pi-commandcode-provider/pull/162) by @patlux, with image-payload assertions, catalog preconditions and process cleanup hardened during the carry. Pi's reasoning behavior is unchanged.
- Require a dedicated entrypoint typecheck against the installed Pi declarations, with compile-time host contracts. Copy model costs and context tiers into independent mutable registration metadata without applying request-time peak pricing; cover registration at peak and off-peak hours through the real Pi loader ([#198](https://github.com/patlux/pi-commandcode-provider/pull/198)).
- Refresh the capability snapshot to `command-code@1.88.3`: advertise image input for `stealth/crouton-alpha`, plus reasoning and selectable efforts for Crouton (`low`/`medium`/`high`/`xhigh`/`max`) and `inclusionai/ling-3.1-flash-1019` (`low`/`medium`/`high`). Use their published output limits of 943,718 and 262,144 tokens respectively, still capped by the model's context window. Pricing and endpoint routing are unchanged.
- Add content-free `/commandcode-diagnostics` reports, per-request body-chunk timing and error categories, plus explicit unknown-price warnings. Measurements use the caller's fetch hook without retaining request bodies. Carried forward from #159 by @patlux; the per-model endpoint routing from the same stack stays with #158.
- Add guarded, bounded and deduplicated catalog maintenance alerts, carrying [#163](https://github.com/patlux/pi-commandcode-provider/pull/163) by @patlux through [#202](https://github.com/patlux/pi-commandcode-provider/pull/202). Two consecutive default-branch catalog failures create or reopen one bot-owned incident, and a processed current success comments and closes it. Recovery can be delayed by newer failed runs; loss of the reserved label can hide an incident and allow duplicates. See `RELEASE.md` for the operational limits and manual triage.

### Integration and validation

- This release includes the diagnostics, routing and reasoning carries [#180](https://github.com/patlux/pi-commandcode-provider/pull/180), [#200](https://github.com/patlux/pi-commandcode-provider/pull/200) and [#201](https://github.com/patlux/pi-commandcode-provider/pull/201), the catalog snapshot [#199](https://github.com/patlux/pi-commandcode-provider/pull/199), the entrypoint gate [#198](https://github.com/patlux/pi-commandcode-provider/pull/198), and the maintenance and entitlement carries #202 and #203.
- Source and packed-package checks use real Pi and Oh My Pi hosts against isolated loopback mocks, including all three Provider API protocols, reasoning/tool/image history and persisted endpoint routing. These checks do not claim live account entitlement, billing accuracy or upstream performance. Existing catalog-workflow action pinning and host-action deprecation warnings remain separate maintenance work.

### Contributors

- @patlux (Patrick Wozniak) — authored the diagnostics, endpoint routing, Oh My Pi reasoning, maintenance policy and Provider API entitlement work carried forward from #159, #158, #162, #163 and #164.
- @pierreraby — reviewed and adapted the carries, added integration and regression guards, updated capability metadata, introduced the real-host entrypoint gate, and prepared this release.

## 0.7.12 - 2026-11-04

- Reuse the shared credential redactor for `/commandcode-status` diagnostic text while preserving URL query, fragment, and userinfo removal. Defensive hardening with synthetic regression coverage, not a confirmed production leak. Carries the shared-redactor fix from #165 by @patlux ([#195](https://github.com/patlux/pi-commandcode-provider/pull/195)).
- Clear the `/commandcode-status` stream-warning slot when the next Responses HTTP request starts, rather than keeping a one-off malformed-reasoning warning until restart. Other transports do not clear the slot; concurrent Responses requests still share it. Carries the warning-reset fix from #165 by @patlux, with precise reset semantics and a real Pi RPC regression ([#194](https://github.com/patlux/pi-commandcode-provider/pull/194)).
- Preserve and double context-tier rates alongside base rates during DeepSeek V4 peak windows on the Provider API path. Copy the readonly catalog into an independent mutable cost table at the native-host boundary. The adapter's mutable return shape is guarded by the project typecheck and mutation tests; this does not extend typecheck coverage to the host entrypoint. This is a synthetic future-proofing case: no current time-priced model has context tiers. Carries the peak-tier fix from #165 by @patlux, with the native-host contract adapted during integration ([#193](https://github.com/patlux/pi-commandcode-provider/pull/193)).
- Reset the transport probe on `/commandcode-refresh` so an upgraded Go account retries the Provider API with the same key. Prevent requests started before a reset or key change from overwriting the new probe result. Carries the refresh fix from #165 by @patlux, with same-key race coverage and a real Pi RPC wiring test ([#192](https://github.com/patlux/pi-commandcode-provider/pull/192)).
- Make server-side taste learning opt-in on the legacy generate transport via `COMMANDCODE_TASTE_LEARNING=1`, always disabled under `CMD_ZDR=1` or `COMMANDCODE_ZDR=1`. Caller headers cannot override this policy, regardless of casing. Document the working-directory, project-slug, and session metadata. Carries the taste-learning fix from #165 by @patlux, with the header-override review concern addressed ([#191](https://github.com/patlux/pi-commandcode-provider/pull/191)).
- Validate pasted `/login` API keys against the configured `COMMANDCODE_API_BASE` instead of always calling production, with a 15-second deadline even when fetch ignores cancellation. An explicitly empty base is preserved instead of silently sending the key to production. Carries the login-validation fix from #165 by @patlux ([#190](https://github.com/patlux/pi-commandcode-provider/pull/190)).
- Read ambient credentials through one shared reader for the Provider API, generate fallback, and quota commands. The generate fallback now follows the documented `.commandcode` → pi → `.omp` file order and accepts the `"command-code": "user_..."` string form. `PI_CODING_AGENT_DIR` redirects the pi slot without falling back to the default pi profile; `.commandcode` and `.omp` still resolve from `HOME`. Carries the credential-reader fix from #165 by @patlux ([#189](https://github.com/patlux/pi-commandcode-provider/pull/189)).
- Require the matching login state token before honoring OAuth callback errors, and reject the local development browser origin `http://localhost:3000`. Invalid callbacks leave the server waiting for the legitimate login. Carried forward from @patlux's #165 (`a918138`); callbacks that omit the state on cancellation now wait for the existing timeout and manual-key fallback instead of cancelling immediately ([#186](https://github.com/patlux/pi-commandcode-provider/pull/186)).
- Add reviewed zero display pricing for `stealth/crouton-alpha`, free up to 1,000 requests per day while the stealth preview lasts, with no fixed expiry published. Refresh the API/pricing snapshots to 96 models, verified on 2026-11-04. CLI capability metadata remains unchanged at `command-code@1.88.2`; Crouton keeps conservative text-only, non-reasoning defaults with a 65,536-token output limit and uses its advertised Chat Completions endpoint ([#188](https://github.com/patlux/pi-commandcode-provider/pull/188)).
- Report generate response-body stalls as timeouts instead of user cancellations, retrying only while no visible content has been emitted and the retry budget remains. Real user cancellations still abort without retry. Carried forward from @patlux's #165 (`cef7402`); the native Provider API transports are unchanged ([#187](https://github.com/patlux/pi-commandcode-provider/pull/187)).
- Add reviewed display pricing for `inclusionai/ling-3.1-flash-1019` after its free preview ended on 2026-11-03 at 16:00 UTC: $0.30 input / $0.90 output / $0.06 cache read per million tokens, with no cache-write charge. Remove the retired `:free` entry and its dated pricing guard, and refresh the 95-model snapshot against the Provider API. The existing `inclusionai/ling-3.1-flash` keeps its own list rates. The CLI still publishes no capability metadata for the 1019 model, so it retains conservative text-only, non-reasoning defaults with a 65,536-token output limit ([#185](https://github.com/patlux/pi-commandcode-provider/pull/185)).
- Refresh the capability snapshot pin to `command-code@1.88.2`; upstream reports no capability or output-limit changes ([#178](https://github.com/patlux/pi-commandcode-provider/pull/178)).
- Stabilize the abort regression test by cancelling after the first observed text delta, verifying iterator completion and upstream closure, and bounding failed-test teardown. Cover immediate and delayed mock responses; no runtime behavior change ([#196](https://github.com/patlux/pi-commandcode-provider/pull/196)).

### Contributors

- @patlux (Patrick Wozniak) — authored the nine auth, credential, privacy, transport, pricing-tier and diagnostic-redaction lots carried forward from #165 through #186, #187 and #189–#195.
- @pierreraby — reviewed and adapted the carries, contributed integration guards and tests, maintained model pricing, stabilized the abort test, and prepared this release.

## 0.7.11 - 2026-10-28

- Refresh the static capability snapshot to `command-code@1.88.1`, which publishes metadata for two models the CLI previously did not describe: `moonshotai/Kimi-K3.1-Pro` finally gains image input, reasoning, and selectable `low`/`high`/`max` efforts instead of the conservative text-only defaults it carried since 0.7.10, and the newly advertised `gpt-6.1-terra` arrives with image input, reasoning, and `low`/`medium`/`high`/`xhigh`/`max` efforts. Neither model publishes a model-specific output limit, so both keep the 65,536-token default. No other model metadata changed ([#175](https://github.com/patlux/pi-commandcode-provider/pull/175)).
- Add reviewed display pricing for `gpt-6.1-terra`, verified against the official pricing page on 2026-10-28: $1 input / $5 output / $0.05 cache read / $1.25 cache write per million tokens up to 272K tokens, and $2 input / $7.5 output / $0.1 cache read / $2.5 cache write above that threshold. The reviewed snapshot now covers all 94 advertised models, so the daily catalog job stops reporting a missing price ([#175](https://github.com/patlux/pi-commandcode-provider/pull/175)).
- Stop counting Oh My Pi's skill-description pre-passes as agent requests in `test-omp-compat.mjs`. OMP 18.13 compresses skill descriptions into routing hints at start-up by calling the configured model once per skill, which added a second `POST /provider/v1/chat/completions` and failed the request-count assertion against an unmodified `main`. Pre-passes are now counted separately, keyed on their body shape (user messages only — agent turns always carry a system prompt), and keep the ordinary mock response under the `403 upgrade_required` scenario so the fallback stays the only failing path. Test-only change; verified against OMP 18.12.6 and 18.13.2 ([#176](https://github.com/patlux/pi-commandcode-provider/pull/176)).

## 0.7.10 - 2026-10-23

- Refresh the static capability snapshot to `command-code@1.88.0`, which drops image input for `xiaomi/mimo-v2.5` and publishes no other metadata change. Add reviewed display pricing for the newly advertised `moonshotai/Kimi-K3.1-Pro` at $2 input / $10 output / $0.2 cache read per million tokens with no cache-write charge, verified against the official pricing page on 2026-10-23; the CLI does not publish capability metadata for it yet, so it keeps conservative text-only, non-reasoning defaults with a 65,536-token output limit until the snapshot catches up. Retire `xiaomi/mimo-v2.5` and `xiaomi/mimo-v2.5-pro`, which neither the API nor the pricing page lists anymore, and drop their display prices. The reviewed snapshot covers all 93 advertised models.

## 0.7.9 - 2026-10-22

- Pin the capability snapshot to `command-code@1.87.2`, covering all 94 advertised models; the `x-command-code-version` header sent on the generate fallback reports that CLI version.
- Add reviewed display pricing for the newly advertised models, verified against the official pricing page on 2026-10-22: `minimax/minimax-m3.1-flash` at $0.15 input / $0.60 output / $0.015 cache read per million tokens, with image input, reasoning and `low`/`medium`/`high`/`xhigh`/`max` efforts; `ornith/ornith-1.5-122b` at $0.16 input / $0.64 output / $0.02 cache read with image input and reasoning but no selectable efforts; and the capacity-limited free `reflection/beam:free`, which gains reasoning with the same five efforts and a 131,072-token output limit. No cache-write charge applies to the new models.
- Add image input, reasoning, and selectable `low`/`medium`/`high` efforts for `meta/muse-spark-open` and `nvidia/nemotron-3.5-super-vl` ([#167](https://github.com/patlux/pi-commandcode-provider/pull/167)).
- Retire models the API no longer advertises: the free `stealth/cat-jam:free` preview, `inclusionai/ling-3.0-flash-sante:free`, and the two promotions that ended on 2026-10-22 — `minimax/minimax-m3.1-flash:free` (10:45 UTC) and `ornith/ornith-1.5-122b:free` (06:00 UTC). Their capability metadata, display prices, dated pricing guards and fixture entries are removed, so `TEMPORARY_PRICING` is empty until the pricing page publishes another dated promotion. The paid variants keep their rates, and Beam's capacity-limited free pricing has no published expiry ([#169](https://github.com/patlux/pi-commandcode-provider/pull/169)).
- Disable npm lifecycle scripts while the catalog checker inspects the published CLI package, so an upstream `preinstall` or `postinstall` script cannot run during model-metadata comparison or synchronization ([#157](https://github.com/patlux/pi-commandcode-provider/pull/157)).

### Contributors

- @sandexzx — refreshed the capability catalog and contributed the reviewed pricing for Beam, MiniMax M3.1 Flash and Ornith 1.5 122B ([#167](https://github.com/patlux/pi-commandcode-provider/pull/167), [#169](https://github.com/patlux/pi-commandcode-provider/pull/169)).
- @pierreraby — independently verified the catalog, pricing and promotion-expiry deltas, and prepared this release.

## 0.7.8 - 2026-10-15

- Redact sensitive text in direct stream errors and normalized context-overflow messages before returning them to the host. This closes two error-reporting paths that did not use the shared redactor; it is defensive hardening, not a claim of a confirmed credential leak ([#155](https://github.com/patlux/pi-commandcode-provider/pull/155)).
- Enforce one overall deadline for quota requests, including fetch implementations that ignore cancellation and stalled JSON/error-body reads. Preserve partial quota data and existing timeout reporting instead of leaving `/commandcode-quota` hanging ([#152](https://github.com/patlux/pi-commandcode-provider/pull/152)).
- Continue to the generate fallback if a Provider API stream iterator rejects after an inspected `403 upgrade_required` response. Keep exactly one start event, expose only the generate result, and propagate unrelated failures unchanged. This is a defensive guard; the iterator-rejection behavior was not reproduced with the tested Pi/OMP adapters ([#154](https://github.com/patlux/pi-commandcode-provider/pull/154)).
- Refresh the static capability snapshot to `command-code@1.82.4`: add image input and reasoning efforts for `google/gemini-4-argon`, `meta/muse-wonder-1.0`, and `Qwen/Qwen3.8-Max-Prime`; replace the retired free Ling 3.1 Flash with `inclusionai/ling-3.1-flash`, preserving its reasoning efforts and 32,768-token output limit. Max Prime has a 131,072-token output limit (#153).
- Fix catalog synchronization with the CLI's new model-object layout. Read explicit input modalities instead of the removed global text-only set, and project the CLI's additional `file` modality onto the host's supported text/image inputs (#153).
- Add reviewed display pricing for Gemini 4 Argon, Muse Wonder, Qwen 3.8 Max Prime, paid Ling 3.1 Flash, Nemotron 3.5 Super VL, Muse Spark Open, and the free Cat Jam preview. Remove the retired free Ling entry. Prices and context tiers were verified against the official pricing page on 2026-10-15; the snapshot covers all 93 advertised models. Cat Jam is free only while its stealth preview lasts, with no published expiry. Models not yet present in CLI 1.82.4 keep conservative capability defaults until upstream metadata is available (#153).

### Contributors

- @karaaslanz — hardened error redaction and quota deadlines, and contributed the defensive generate-fallback guard (#155, #152, #154).
- @sandexzx — refreshed the capability catalog and reviewed pricing for Gemini 4 Argon and Muse Wonder, forming the basis of the updated catalog release (#153).
- @pierreraby — independently reviewed and validated the contributor changes before the maintainer follow-ups (#152, #153, #154, #155).

## 0.7.7 - 2026-10-11

- Recognize the `off` reasoning effort now published for the DeepSeek V4 and V4.1 models, so the catalog parser no longer rejects it and the generate transport never forwards `off` as `reasoning_effort`. The Provider API and Oh My Pi adapters translate the level from the model's thinking metadata on their own wire.
- Refresh the static capability snapshot to `command-code@1.79.2`: add `claude-haiku-5-5`, `mistral/mistral-large-4` (image input, 262K output limit), and the free `stealth/glyph-cluster:free`; retire `stealth/pixel-canary` and `stealth/space-bunny-alpha`.
- Add reviewed display pricing for the refreshed catalog — `claude-haiku-5-5` with its 100K long-context tier, `mistral/mistral-large-4`, and the free `stealth/glyph-cluster:free` — drop the retired `stealth/space-bunny-alpha`, and correct the `claude-sonnet-5-5` cache-read rate to $0.10 per million tokens, verified against the official pricing page on 2026-10-09. The snapshot now covers all 87 advertised models.
- Fix `400 input[N].call_id` failures on the `/alpha/generate` fallback by shortening compound Responses tool-call ids (`<call_id>|<item_id>`, 73 characters in the reported session) to the 64-character wire limit. The mapping is deterministic per request and shared by tool calls and their results, so pairing is preserved and distinct ids never collide; short ids pass through unchanged and the Provider API path is untouched ([#141](https://github.com/patlux/pi-commandcode-provider/issues/141)).
- Replay prior assistant reasoning on the generate transport so the model can see its own earlier thinking on follow-up turns, matching the Command Code CLI's `/alpha/generate` wire (`toWireMessages` in `command-code@1.79.2`), which replays every thinking block as a `reasoning` part with no model check and no signature. Prior reasoning was dropped in 0.5.0, which made multi-turn tasks whose state lives only in thinking — plans, games, consistency checks — silently re-decide on the fallback transport.
- Reject local OAuth callback requests that carry an untrusted browser `Origin` before any callback payload is processed, so a cross-origin forged `text/plain` POST (including a forged `access_denied`) can no longer terminate a pending browser login ([#149](https://github.com/patlux/pi-commandcode-provider/pull/149)). Origin-less local clients, the trusted Command Code/localhost origins, and the state-mismatch flow are unchanged.

### Contributors

- @sandexzx — refreshed the Command Code catalog to `1.79.2`, taught the parser the new `off` reasoning effort, and added the matching reviewed pricing (#145).
- @szpoont — reported the generate fallback's `call_id` length failures with a reproducible session export (#141).
- @LongLongBigInt — diagnosed the dropped assistant reasoning across generate turns and contributed the replay fix with cumulative fixtures (#146, #148).
- @karaaslanz — hardened the local OAuth callback against forged browser origins and caught the short-ID collision edge case in the tool-call ID fix (#144, #149).

## 0.7.6 - 2026-10-06

- Correct the display input price for `stepfun/Step-3.5-Flash` to $0.09 per million tokens and add the `Qwen/Qwen3.6-Plus` long-context tier above 256K tokens, verified against the official pricing page on 2026-10-06. Mark the unchanged, expired `qwen-3.7-max-2x-usage` badge as reviewed in the pricing checker while keeping it visible in reports; changed deal terms and price drift still require review.
- Restore incremental reasoning on the Provider API OpenAI Responses wire by translating Command Code's non-standard `response.reasoning.delta` events into the canonical `response.reasoning_text.delta` before they reach pi-ai, including valid trailing frames without a final blank line. Reasoning now streams while the reasoning item is still open instead of appearing only at `response.output_item.done`. Unsupported reasoning event shapes remain unchanged and produce a content-free warning in `/commandcode-status`. Reproduced with `deepseek/deepseek-v4.1-flash-fast`; standard Responses events, Chat Completions, Anthropic Messages, and the generate fallback are unchanged.
- Add a read-only `npm run check:commandcode-pricing` command that compares the live Provider API catalog and the official pricing page against `MODEL_COSTS`, reporting missing local prices, changed base rates and context tiers, time-policy drift, and expired promotions. It runs in the daily catalog workflow and applicable pull requests, publishes its report to the Actions summary, and never edits prices.
- Add reviewed display pricing for the October catalog additions — `claude-sonnet-5-5`, `gpt-6.1-sol` (with its 272K long-context tier), `deepseek/deepseek-v4.1-flash-fast`, and the free `inclusionai/ling-3.1-flash:free`. Apply the DeepSeek V4 weekday peak-pricing window to `deepseek/deepseek-v4.1-flash-fast`. Models absent from `MODEL_COSTS` silently fall back to a zero display cost, so the snapshot now covers all 85 advertised models.

### Contributors

- @sandexzx — added October catalog display pricing (#135), built the pricing-drift checker (#136), and restored incremental Responses reasoning (#138).

## 0.7.5 - 2026-10-06

- Harden the `test-pi-local.mjs` temp-home cleanup against transient `ENOTEMPTY` when RPC children flush session files while exiting: poll with fresh removal attempts instead of relying on `maxRetries`, whose behavior on `ENOTEMPTY` varies across Node versions. Test-only change; the 0.7.4 release run failed on this cleanup after all tests had passed.

## 0.7.4 - 2026-10-05

- Use the Provider API's OpenAI Responses wire (`/provider/v1/responses`) for models whose `/provider/v1/models` entry advertises `/responses`, keeping OpenAI Chat Completions for chat-only models and Anthropic Messages for Claude. The wire is resolved per model from `supported_endpoints`, falling back to Chat Completions when the catalog omits the field. This also enables prompt caching (`prompt_cache_key` is forwarded on `/responses` but ignored on `/chat/completions`): repeated prefixes bill at cache-read instead of full input price ([#132](https://github.com/patlux/pi-commandcode-provider/issues/132), [#133](https://github.com/patlux/pi-commandcode-provider/pull/133)).
- Sweep orphaned `commandcode-models.json.<pid>.tmp` files older than one hour on the next successful catalog refresh, and use a unique temp name per attempt so concurrent hosts never share one. Hosts killed mid-write no longer accumulate temp files ([#130](https://github.com/patlux/pi-commandcode-provider/issues/130), [#131](https://github.com/patlux/pi-commandcode-provider/pull/131)).

### Contributors

- @Mario-pereyra — designed the OpenAI Responses wire and authored the routing implementation carried forward in #133 (#124).
- @maxitromer — traced the missing cache key on the Provider API path and proposed the fix directions (#132).

## 0.7.3 - 2026-09-28

- Register an Oh My Pi usage provider alongside the Command Code models, so OMP reports the account's 5-hour and weekly usage windows, credits remaining and used against the billing-period pool, and the current plan wherever it reads provider usage. The report is built from the same alpha endpoints and credentials `/commandcode-quota` uses rather than a second fetch, and sections the API does not report are listed as unavailable instead of being displayed as zero usage. pi has no `usage` field and ignores it ([#120](https://github.com/patlux/pi-commandcode-provider/pull/120)).
- Apply DeepSeek V4 weekday peak pricing to estimated request costs from 01:00–04:00 and 06:00–10:00 UTC, while keeping weekends off-peak and using the same request-time rate selection on the native Provider API and legacy generate transports (#122).

### Contributors

- @aarisr — implemented the Oh My Pi usage-provider integration and contributed the underlying quota-surface changes (#120).
- @pierreraby — co-authored and validated the Oh My Pi usage integration (#120).
- @karaaslanz — implemented the DeepSeek V4 peak-pricing correction (#122).

## 0.7.3-next.0 - 2026-09-26

- Validate the tag-triggered release workflow end to end using npm Trusted Publishing. The workflow verifies versions and Git refs, tests the packed and registry-installed package in Pi and OMP, and creates a GitHub Release only after verification ([#117](https://github.com/patlux/pi-commandcode-provider/pull/117)).
- This prerelease tests release automation only; provider runtime behavior is unchanged from 0.7.2. It is published to `next`, leaving `latest` on 0.7.2.

## 0.7.2 - 2026-09-24

- Send pi's system prompt and tool declarations on the `/alpha/generate` fallback with pi 0.86+, which moved them into transcript system messages. Plans without Provider API access use this transport, where models wrote tool calls as plain text instead of calling tools (#108, #109, #110).
- Stop writing model catalog warnings directly to the console, which can corrupt the host TUI. Diagnostics remain available through `/commandcode-status`.
- Refresh the Command Code CLI catalog to `1.65.0`, adding image input, reasoning, and effort levels for `claude-opus-5-5`, `gpt-6-sol`, `gpt-6-luna`, `stepfun/Step-5-Preview`, `xai/grok-4.7`, `z-ai/glm-5.3-flashx`, and `stealth/space-bunny-alpha`, image input for the `xiaomi/mimo-v2.6-*` models, and reasoning for `meituan/LongCat-2.0`, which replaced `meituan/LongCat-2.0:free` (#106).
- Add reviewed display pricing for these models and the now paid `meituan/LongCat-2.0`, including the temporary Grok 4.7 launch discount through 2026-09-27, and the long-context rates above 272K tokens for GPT-6 and GPT-5.6 models (#106).
- Use a decodable PNG in the pi end-to-end image test, which pi 0.87 resizes before forwarding (#108).

### Contributors

- @domye — identified the pi 0.86 TranscriptContext change and opened the generate-transport fix (#108).
- @pierreraby — reproduced the root cause on pi 0.87.1 and proposed resolving the context in the host-aware layer (#108).
- @cwjcharles and @forkyyyyy — diagnosed the generate fallback and validated a local fix (#110).
- @transtone, @yoruboku, and @azarelga — reported and reproduced the plain-text tool calls (#109, #110).
- @barisgit — kept catalog warnings off the console to protect pi's TUI (#111).

## 0.7.1 - 2026-09-18

- Normalize nullable type arrays for `google/gemini-*` tools on the generate transport to avoid the gateway's `any_of` validation error, preserving required fields, literal data, and schemas for unrelated models (#99, #103).
- Refresh the Command Code CLI catalog to `1.56.0`, adding image input, reasoning effort levels, a 131,072-token output limit, and reviewed display pricing for `Qwen/Qwen3.8-Omni-Flash` (#102).
- Correct the Oh My Pi update instructions to use `omp plugin install pi-commandcode-provider --force` for npm-installed plugins (#104).

### Contributors

- @JaimeGonzalezVallejo — reported the Gemini nullable-schema failure, contributed the fix and regression tests, and verified it against the live endpoint (#99, #103).
- @Newbie-troll — corrected the Oh My Pi plugin update instructions (#104).

## 0.7.0 - 2026-09-15

- Honor host-resolved image input on the generate transport, including explicit text-only restrictions; fall back to catalog metadata only when host input is absent or empty. Filter unsupported modality strings without unsafe casts.

- Reset the generate transport's idle timeout on every received chunk, allowing active reasoning streams to exceed the timeout overall while still aborting stalled streams (#87).

- Batch consecutive tool-result images after all tool results on the generate transport, preventing interleaved user messages from breaking multi-tool turns with "Tool result is missing".

- Add display pricing for DeepSeek V4.1 Flash, Qwen 3.8 Max 0902, Gemini 3.8 Flash, Muse Spark 1.3 variants, LongCat 2.0 free, and Ling 3.0 Flash Sante free. Verify against the September 15 pricing page and live 69-model catalog; correct DeepSeek V4 Flash and Vision Exp off-peak prices to $0.15/$0.60 with $0.003 cache reads per million tokens.

- Refresh model capabilities to `command-code@1.54.0`: add DeepSeek V4.1 Flash image input and `low`/`high`/`max` efforts, GPT-6 Astra capability metadata, Grok 4.6 image input, and MiniMax M3 efforts. Ling 3.0 Flash Sante is reasoning-capable with a 32K output limit but has no published selectable effort levels. Catalog metadata does not make models absent from the Provider API selectable.
- Replace manual Muse Spark efforts with upstream levels: remove `minimal` for all five models and add `max` for Muse Spark 1.3.
- Rebind a host's preselected built-in Command Code model to the extension's registered transport at session start, preserving configured endpoints and generate fallback on Oh My Pi.
- Make the daily catalog sync self-healing: it now removes manual effort overrides once upstream publishes its own levels and includes that change in the automated pull request.
- Fix the pi end-to-end mock against pi 0.85 and newer by matching Anthropic Messages paths independently of query parameters.

### Contributors

- @pierreraby — repaired catalog synchronization and Pi integration tests (#95).
- @SamYue1 — refreshed model capability metadata (#98).
- @myohei — added and verified model pricing (#93).
- @Star-233 — fixed parallel tool-result image ordering and contributed pricing coverage (#84, #85).
- @leon-zym — fixed stream idle timeout handling (#88).
- @djymike — honored host-resolved input modalities (#94).
- @dangvanthanh, @newCman1, and @eibednejo — contributed overlapping catalog, pricing, reasoning, and image fixes (#86, #91, #92).
- @zidanefaqih and @Alice39s — independently validated catalog behavior and provided review evidence (#93, #98).

### Validation

- Full automated suite and CI, including real Pi and Oh My Pi mock-API integration tests.
- GOAT live E2E passed: reasoning, multi-turn history, runtime commands, abort, tools, vision, and packed artifact.
- Go live E2E remains unverified: the test account returned insufficient credits on its first request. Generate transport mock coverage passes.

## 0.6.4 - 2026-09-03

- Refresh the generated Command Code capability catalog from `command-code@1.40.1` to `command-code@1.44.0`, adding current image-input, reasoning, effort, and output-limit metadata for newly published models.
- Expose selectable thinking levels (`minimal`, `low`, `medium`, `high`, `xhigh`) for `meta/muse-spark-1.3` and `meta/muse-spark-1.3-contributor`, so Pi and Oh My Pi forward the selected `reasoning_effort` instead of keeping thinking disabled.

### Contributors

- @heie54 — added and validated Muse Spark 1.3 reasoning support (#80).

## 0.6.3 - 2026-09-02

- Fix Oh My Pi chat returning `401 Invalid 'Authorization' header` after `/login`: OMP kept the unresolved `$COMMAND_CODE_API_KEY` placeholder as a literal config API key that shadowed its stored credentials and was sent as the Bearer token. The placeholder is now registered only on pi, where it keeps the API-key login method and `--api-key` working next to OAuth; on OMP the provider omits `apiKey` unless a real key is configured. Placeholders passed by the host are also resolved or stripped on the Provider API and compat stream paths, and the legacy generate transport resolves its key through the same rule.
- Cover stored `/login` OAuth and API-key credentials, `--api-key`, and env keys end to end on both pi and Oh My Pi, asserting the exact Bearer token the mock API receives. CI now runs the pi end-to-end suite against a real `pi` binary instead of skipping it.

### Contributors

- @ebreen — reported and diagnosed the Oh My Pi `/login` 401, and opened the fix that this release builds on (#78).

## 0.6.2 - 2026-09-02

- Fix `omp plugin install` on Oh My Pi 18.x, which rejected 0.6.1 because its pi-ai lacks the `registerApiProvider` export; the compat registration now resolves at runtime and is skipped on hosts that register custom APIs themselves.
- Run the Oh My Pi compatibility suite against a real `omp` binary in CI as a required check, and assert there that the extension loads against OMP's bundled pi packages.
- Pin the CI memory benchmark and Oh My Pi jobs to Bun 1.4.0, Node 22.23.2, and pi 0.84.4.

### Contributors

- @AmeMizuki — reported the failing `omp plugin install` on Oh My Pi 18.1.2.

## 0.6.1 - 2026-09-01

- Expose selectable thinking levels (`minimal`, `low`, `medium`, `high`, `xhigh`) for `meta/muse-spark-1.1`, `meta/muse-spark-1.2`, and `meta/muse-spark-1.2-contributor` through a manual catalog override, so `/thinking` and `Shift+Tab` no longer stay locked on `off` for these reasoning models.
- Start from the cached model catalog and refresh it in the background instead of blocking host startup on the catalog request; a first start without a cache still waits for the live catalog.
- Register the `commandcode-custom` API in the `@earendil-works/pi-ai/compat` registry so sibling extensions that stream with the active Command Code model no longer fail with `No API provider registered for api: commandcode-custom` on plain pi.
- Assert structural catalog invariants in the model tests so the daily catalog sync no longer fails on every upstream change.
- Display the monthly renewal date and remaining days in `/commandcode-quota`.
- Stop silently dropping `role: "developer"` messages (for example OMP advisor steering notes, reminders, and nudges). `/alpha/generate` only accepts `user`, `assistant`, and `tool` roles, so developer messages are now forwarded as `user` messages with identical content in the same chronological position instead of disappearing from the request.
- Add `Qwen/Qwen3.8-Flash` and `z-ai/glm-5.3-flash` with their verified reasoning efforts (`low, medium, xhigh` and `low, high, max`) and display pricing.
- Refresh static model capabilities from `command-code@1.40.1`, adding `claude-fable-5-1`, `deepseek/deepseek-v4-flash-fast`, and `tencent/hy4-preview` with their reasoning efforts, adding `moonshotai/Kimi-K3` efforts and the `z-ai/glm-5.3-flash` output limit, and dropping the retired `stealth/ox-alpha` and `minimax/minimax-m3-free`.
- Refresh display pricing for the current 62-model catalog, adding `claude-fable-5-1`, `deepseek/deepseek-v4-flash-fast`, and `tencent/hy4-preview`, removing the retired `stealth/ox-alpha`, `minimax/minimax-m3-free`, and `minimax/minimax-m2.7-free`, and ending the expired Claude Sonnet 5 introductory and Gemini 3.7 Flash promotional windows.
- Fix `npm run sync:commandcode-catalog` and `npm run check:commandcode-catalog` on Windows by spawning npm through the shell.
- Add a `refresh-model-catalog` agent skill with cross-platform helper scripts that snapshot the live model catalog and regenerate the pricing fixture from `MODEL_COSTS`.

### Contributors

- @warc0s — preserved developer messages on the `/alpha/generate` transport with OMP advisory coverage.
- @jagaliano — added the quota renewal date and diagnosed the failing daily catalog sync.
- @ThomasByr — added GLM 5.3 Flash and Qwen 3.8 Flash and contributed the `refresh-model-catalog` skill.
- @hjshin-ubob — proposed selectable thinking levels for the Muse Spark models.
- @Sokoshy — analyzed the `commandcode-custom` compat registry failure on plain pi.
- @CoderTCY — measured and proposed the cache-first catalog startup.
- @MertSoylu — reported the missing GLM 5.3 Flash effort levels.

## 0.6.0 - 2026-08-25

- Allow switching from a vision-capable model to a text-only model by omitting historical image tool results while preserving their text output; direct image prompts still fail clearly.
- Stream incremental tool-call arguments from the `/alpha/generate` transport instead of waiting for the final complete tool-call event.
- Add a daily GitHub Actions synchronization job that opens or updates a pull request for CLI version, image capability, reasoning, effort, and output-limit changes in the latest published Command Code catalog.
- Refresh static model capabilities from `command-code@1.32.2`, separating reasoning support from selectable effort levels and honoring model-specific output limits.
- Reject truncated, aborted, and network-failed generate streams instead of reporting partial responses as successful.
- Normalize malformed tool results and synthesize missing tool results so follow-up requests preserve valid tool-call history.
- Refresh display pricing for all 58 current models, including Gemini 3.7 Flash, Qwen 3.8 27B, Ox Alpha, Muse Spark 1.2, and Grok 4.6 long-context rates.
- Accept the official `COMMAND_CODE_API_KEY` and `CMD_ZDR` environment variables while retaining legacy aliases.
- Align generate request metadata with the CLI by forwarding stable session IDs, optional temperature, and the CLI user agent.
- Validate manually pasted API keys, use the CLI's two-minute browser timeout, and reject OAuth state mismatches without closing the callback server.
- Add `/commandcode-quota` with live credits, plan, usage totals, and rolling-limit diagnostics from Command Code's alpha usage endpoints.
- Add `zai-org/GLM-5.3` with its verified reasoning efforts and display pricing.
- Prefer Command Code's Provider API (`/provider/v1/chat/completions` and `/provider/v1/messages`) and automatically fall back to the existing `/alpha/generate` transport only when the Provider API returns `403 upgrade_required` for a Go-plan account.
- Remember the detected transport for the running process, re-detect it when credentials change, prevent stale in-flight requests from overwriting the new credential's transport, and never fall back for unrelated authentication, permission, rate-limit, network, or server failures.
- Use Pi's native OpenAI- and Anthropic-compatible providers for Provider API streaming, including adaptive thinking for current reasoning-capable Claude models, while preserving the existing hardened generate transport, dynamic model discovery, offline cache, refresh/status commands, pricing, and OAuth credentials.
- Let `/login` use browser authentication, an explicit API-key prompt, or a directly pasted API key.
- Add optional zero-data-retention headers through `CMD_ZDR=1` and the legacy `COMMANDCODE_ZDR=1` alias.
- Refresh GPT-5.6 Terra and Luna display prices after their temporary 50% promotion ended, and display the current DeepSeek V4 off-peak rates for its time-dependent pricing.
- Add isolated live E2E profiles for separate Go-, GOAT-, and Provider-plan credentials, covering transport selection, reasoning across turns, quota identity, aborts, tools, GOAT vision, Go image rejection, and packed-package validation.
- Fix extension load failure on newer pi hosts that reject registering a custom API under a built-in name (`openai-completions`); register under `commandcode-custom` instead and restore the real wire API before native compat dispatch.

### Contributors

- @jagaliano — added the live quota dashboard and hardened its integration.
- @omariqbalnaru — fixed custom API registration for Oh My Pi 17.4.0.
- @ThomasByr — added GLM-5.3 pricing and reasoning levels.
- @newCman1 — added DeepSeek V4 vision model support.

## 0.5.1 - 2026-08-11

- Add model-specific image input capabilities from the `command-code@1.15.1` catalog and forward user and tool-result images using the current Command Code wire format.
- Update the Command Code client version header to `1.15.1`.

### Contributors

- @DiyarD — reported missing vision support for GPT-5.6 Luna, Muse Spark 1.2, and other vision-capable models.

## 0.5.0 - 2026-08-07

- Stop replaying completed assistant reasoning traces to Command Code while preserving visible text and completed tool calls in follow-up request history.
- Add `/commandcode-refresh` and `/commandcode-status` commands for safe model-catalog refreshes and redacted diagnostics.
- Bound model discovery to a configurable 10-second timeout so a slow Provider API cannot block pi startup; timed-out discovery uses the validated cache when available.
- Normalize Command Code context overflow failures so pi can auto-compact and retry, while leaving unrelated rate-limit and capacity errors unchanged.
- Keep the legacy `/alpha/generate` integration explicitly text-only: image input and image tool results are rejected instead of being silently dropped, and models do not claim image capability until the protocol exposes documented support and limits.
- Replace blanket reasoning metadata with model-specific Command Code effort support. Known models expose a `thinkingLevelMap`, and selected supported Pi levels are forwarded as `params.reasoning_effort`; unsupported or unknown models do not receive reasoning request fields.
- Add repository commands for testing the current checkout either in a logged-out, automatically cleaned-up pi environment or with existing credentials and only Command Code models enabled.
- Refresh display pricing for the current Command Code model catalog, remove expired Qwen promotional rates, add current free and discounted models, and require review when temporary prices expire.
- Use the host-provided `pi-ai` and `pi-coding-agent` core packages instead of installing private runtime copies, including for local and out-of-store development checkouts.
- Fix cached input tokens being counted twice.

### Contributors

- @IfkumRfnl — fixed cached input token accounting.

## 0.4.3 - 2026-08-02

- Allow pi to start when model discovery is unavailable. The provider now caches the last successfully fetched model catalog so previously discovered Command Code models remain selectable offline; a first offline start without a cache keeps Command Code unavailable until `/reload` succeeds.

### Contributors

- @k3-2o — reported that the model-list fetch blocked pi startup when offline.

## 0.4.2 - 2026-07-05

- Fix Oh My Pi extension validation by avoiding the missing `calculateCost` export from OMP's legacy `pi-ai` shim.
- Add a regression test that locks the local Command Code cost calculation to pi-ai's upstream `calculateCost` behavior.

### Contributors

- @CoderTCY — reported the Oh My Pi installation failure.

## 0.4.1 - 2026-06-16

- Use the explicit `$COMMANDCODE_API_KEY` provider registration syntax expected by newer pi versions, removing the startup deprecation warning while keeping legacy placeholder compatibility.
- Refresh development dependency lockfile entries to resolve npm audit findings for `tsx`/`esbuild` and `protobufjs`.

### Contributors

- @plumj-am — fixed the pi provider `apiKey` deprecation warning.
- @cad0p — reported retry/deprecation-related issues that helped validate the current behavior.
- @bl4zee1g — reported provider availability concerns that prompted additional local/live validation.

## 0.4.0 - 2026-06-02

- Add retry mechanism for transient HTTP errors (429, 5xx) and stream-level errors, configurable via pi `settings.json` `retry.provider` fields (`timeoutMs`, `maxRetries`, `maxRetryDelayMs`). Supports exponential backoff with jitter and `Retry-After` header.

## 0.3.1 - 2026-05-29

- Bump CLI version header to `0.29.0` for Command Code API parity.
- Harden PR security pipeline CI configuration.

## 0.3.0 - 2026-05-28

- Add OMP (Oh My Pi) provider compatibility: support `~/.omp/agent/auth.json` auth path, handle OMP's env-var-name-as-apiKey quirk, convert OMP system prompt arrays to text.
- Close open thinking blocks before starting text or tool output to prevent event ordering issues when upstream omits `reasoning-end`.
- Correct DeepSeek V4 Pro discount as permanent (no expiry), not time-limited.
- Correct DeepSeek V4 Flash cache-read rate to $0.028/M and add xiaomi/mimo models to pricing table.
- Upgrade pi dependencies from `@mariozechner` 0.72.0 to `@earendil-works` 0.75.5.
- Move `pi-coding-agent` to optional peerDependencies.

## 0.2.0 - 2026-05-27

- Stream `reasoning-delta` events incrementally instead of buffering the full thinking block until `reasoning-end`. Emits `thinking_start`, `thinking_delta`, and `thinking_end` events as they arrive so the UI can show reasoning in real time.
- Close open text blocks on `reasoning-start` and `reasoning-delta` so thinking and text never overlap in the output.
- Add live display pricing (`MODEL_COSTS`) for known Command Code models. Cost falls back to zero for models not yet in the price table until the Provider API exposes pricing directly.
- Fetch models from the Command Code Provider API at startup (inherited from upstream 0.1.1) and overlay the static cost table.

## 0.1.1 - 2026-05-26

- Align Command Code generate requests with CLI `0.27.2` headers and payload shape.
- Support official Command Code CLI auth files using the `command-code` credential key.
- Handle `reasoning-start` and ignore streamed `tool-result` events.
- Cap generated `max_tokens` by the selected model and the Command Code output limit.

## 0.1.0 - 2026-05-05

- Initial public release.
