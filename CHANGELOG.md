# Changelog

Curated, human-written notes for the OutboundSync Agent Skills pack. The pack uses Calendar Versioning with tags `YYYY.MM.DD.N` (UTC date); each skill also carries its own `metadata.version`.

- Add entries under `## Unreleased` in the PR that makes the change.
- [GitHub Releases](https://github.com/outboundsync/skills/releases) are published automatically from commit subjects on every merge to `main`.
- Each release moves the `## Unreleased` lines under the new tag automatically, through a bot PR that merges itself. Don't hand-edit release sections.

<!-- release entries -->

## Unreleased

## [2026.12.31.0] - 2026-12-31

- **api** (1.8.0): sync `status` includes `held` (source CRM sync off; not a failure). Metrics add `held`. `retry_sync` and `retry_source_syncs` cover held HubSpot/Salesforce syncs. Destinations expose `bindings[]`, `includeSyncContext`, and `forwarding`; destination POSTs can carry an additive `outboundsync` sibling.
- **preflight** (1.5.0): `GET /sources` now names `syncEnabled` and destination `forwarding` / `includeSyncContext`. A source with CRM sync off is an advisory `CRM sync off` on the Integration config line, not a launch gate.
- **sync-monitoring** (1.5.0): CRM sync metrics include `held`, which does not fail the CRM syncs row. Held HubSpot/Salesforce syncs can be retried once source sync is back on. The remediation table covers the Salesforce API request limit (`retries_exhausted`, OS-2570) and a deactivated source owner (`config`, OS-2561).

## [2026.12.23.0] - 2026-12-23

- **sync-monitoring** 1.4.5: Attio, Close, HighLevel and Pipedrive now retry CRM 5xx, timeouts and network errors as well as 429. New `retries_exhausted` remediation for events whose automatic retries ran out, which now count toward `sync.failed`. A recovered retry always updates the original sync.

## [2026.12.11.0] - 2026-12-11

- **api** (1.7.1): `GET /workspace` `permissions[]` includes `audit.read`. `replay_destination_delivery` returns `409` when destinations are not on the connection's plan (this skill still does not call it).
- **sync-monitoring** 1.4.4: the `config` remediation row covers Salesforce setup failures (validation rule, missing default record type, failed flow, API access turned off for the integration user), which now report their own `reason` instead of `unknown` (OS-2445).

## [2026.12.03.1] - 2026-12-03

- **sync-monitoring** 1.4.3: reserved record-write events are now named `sync.contact_created`, `sync.company_created` and `sync.duplicate_detected` (HubSpot and Salesforce only; OS-2234). The `config` remediation row covers a missing or hidden OutboundSync Salesforce `OS…__c` field and the **Create Fields** fix (OS-1462).

## [2026.12.03.0] - 2026-12-03

- **Codex plugin**: `codex plugin marketplace add outboundsync/skills`, then `codex plugin add outboundsync@outboundsync`, installs all 15 skills plus the hosted OutboundSync MCP server (Bearer token from `OUTBOUNDSYNC_API_KEY`). New `.codex-plugin/plugin.json`; the `plugin-manifest` rule now checks it too (OS-1250).

## [2026.12.02.1] - 2026-12-02

- **Claude Code plugin**: `/plugin marketplace add outboundsync/skills`, then `/plugin install outboundsync@outboundsync`, installs all 15 skills plus the hosted OutboundSync MCP server (`Authorization: Bearer ${OUTBOUNDSYNC_API_KEY}`). New validator rule `plugin-manifest` (OS-1249).

## [2026.12.02.0] - 2026-12-02

- **api** (1.7.0): documents workspace reads and writes (`/workspace`, members, invitations, allowed email domains) and `GET /me` `workspace` (`{ id, name, role }` or null). This skill calls the reads only.

## [2026.11.23.0] - 2026-11-23

### Fixed

- sync-monitoring: webhook resources include `consecutiveFailures` and `lastError`; Salesforce `INVALID_SESSION_ID` is retried once with a fresh token (then `reconnect`), and HubSpot retries a contact create that races another event for the same email.

## [2026.11.17.4] - 2026-11-17

### Fixed

- **sync-monitoring** (1.4.1): support batch-requeue covers HubSpot and Salesforce only. Close was listed, but the only batch requeue path in the API (`admin/services/webhooks.service.ts`) is HubSpot/Salesforce.

## [2026.11.17.3] - 2026-11-17

- **api** (1.6.0): documents `GET /setup` (`get_setup_status`) and `POST /sources/:sourceId/syncs/retry` (`retry_source_syncs`). `/setup` reports wizard progress and plan entitlement (`syncEntitled`), not whether a connection can live-sync now (`/account/status`). The bulk source retry is a write this skill does not call.
- **sync-monitoring** (1.4.0): names `retry_source_syncs` as the HubSpot/Salesforce batch requeue (still not called here), alongside per-sync `retry_sync` and support.

## [2026.11.17.1] - 2026-11-17

### Added

- **API sync:** a scheduled `API sync` workflow keeps the skills in step with the OutboundSync API's public OpenAPI spec. When the spec changes, a Cursor CLI agent updates the skills and a PR opens for review. New validator rule `endpoint-map-openapi` checks the api skill's REST ↔ MCP map against the committed snapshot (`api-sync/openapi.snapshot.json`), and `write-tools-named` reads write tools from it. Until the first sync PR adds the snapshot, `endpoint-map-openapi` only warns and `write-tools-named` keeps its built-in list.

## [2026.11.17.0] - 2026-11-17

### Changed

- **Docs:** CONTRIBUTING's "After merging" now describes the automatic website sync. outboundsync.com copies the pack and updates its skills docs through a sync PR, so there's no manual mirror step.

## [2026.11.16.2] - 2026-11-16

### Added

- **Skip free email domains** (OS-1753): **preflight** (1.4.0) reads the new `/sources` `config.excludeFreeEmailDomains` and `config.salesforceNoCompanyAccount` fields and adds advisory suffixes to the Integration config line when free email domains aren't skipped or a Salesforce Contact source doesn't create a dedicated Account. **api** (1.5.3) documents `notes[]` on `/syncs` rows. **crm-analysis** (1.2.2) explains how HubSpot and Attio companies are matched when a contact uses a free email domain.
- **sync-monitoring** (1.3.0): documents the `sync.failed` payload (`reason`, `remediation`, `consecutiveFailures`), the seven remediation categories with the action for each, and paused syncs. A CRM auth, billing, or app-not-installed error fires `sync.failed` on the first failure and pauses that source × connection until reconnect. Other failures still need 3 in a row, and transient errors never count. Events skipped while paused show as `sync_circuit_open` errors and are not replayed automatically.
- **integrations** (1.2.0) reads the directory feed's new `pairings` and `combos` fields to confirm tool + CRM pairings, block-list support, and pairing status, and links the tool + CRM guide page (`/integrations/<tool>-<crm>/`). Falls back to the detail page when the fields are absent. Pipedrive and HighLevel are named as CRM targets.
- **Status layout** in `CONVENTIONS.md`, generalized from `preflight`. The `##` heading is the verdict, followed by a 20-cell `█░▒` gauge, then `###` cards with a context line and mark-first bullets, then `Next`. There is one UNVERIFIED vocabulary: a failed call is never an empty result.
- **sync-monitoring** is now a health dashboard. Its gauge covers Access, Endpoints, Deliveries, Events, and CRM syncs (7-day `get_syncs_metrics`). A `## Mutations` table names every webhook write tool, and `### Proposed change` / `### Applied` cards cover the write flow.
- **api**: new Access, Plan, Prior outreach, Blocklists, and Metrics cards. `references/endpoints.md` is now the pack's single REST ↔ MCP map (all 35 MCP v0.4.0 tools), with access rules, enums, pagination, rate-limit headers, and the MCP error envelope.
- **crm-analysis**: a formal output contract with a verdict heading, a field-coverage gauge, a Field check card (the router's compact fields), and ranked results with bars relative to the top row. All nine examples are re-rendered.
- Rendered `references/examples.md` for `api`, `sync-monitoring`, `email-authentication`, and `sending-domain-quality`, plus a new UNVERIFIED example for `preflight`.
- Validator rule `endpoint-map-consistent`. The PR 1 content rules are now errors.

### Fixed

- **api** (1.5.2): a `403` from an account with no API-enabled connection now points to OutboundSync support. API access is an admin toggle, not a dashboard setting.
- **api** (1.5.1): the MCP no longer retries an API `504` on its own, because the same window would hit the 20s query limit again. Narrow `from`/`to` or pass `connectionId` before calling again.
- **sync-monitoring** (1.3.1): corrects the automatic-retry claims to match production. The `rate_limited` and `network_transient` remediation text says the sync retries automatically, but only some cases are re-queued. HubSpot re-queues 429, 5xx, and network errors. Salesforce re-queues record-lock errors only. Attio, Close, HighLevel, and Pipedrive re-queue 429 only. Everything else stays an `error` sync until it's retried. Also documents which CRMs update the original sync on a successful retry.
- **api** (1.5.0): every API error is JSON. An unknown or unshipped path returns `404` `"Cannot GET …"` instead of the dashboard's HTML with `200`. Heavy reads (`/contacts/outreach`, `/account/metrics`, `/syncs`, `/syncs/metrics`, `/sources/:sourceId/syncs`, `/requests/metrics`, `/destinations/:id/deliveries/metrics`) stop at a 20s query limit and return `504`, not a `503` HTML page. Narrow `from`/`to` or pass `connectionId`. Sync metrics classify like `list_syncs`, so `success + warning + error` equals the listed syncs, and a sync with no recorded result counts as `error`. The MCP `timeout` code is distinct from an API `504` (`upstream_error`).
- **preflight** (1.3.1): unknown paths no longer return HTML with `200`. They are JSON `404`s, and a non-JSON body now means the hosting layer answered during a deploy or incident.
- **api** (1.4.1): the `X-RateLimit-*` headers come from the per-account sliding-window limit only. They are absent on `/contacts/outreach`, which is a fixed-window bucket, and on the per-IP `429`, so treat them as optional and fall back to `Retry-After`. `Reset` is the number of seconds until the next request slot frees up.
- **API/MCP drift** against the live API and MCP v0.4.0:
  - `/sources` is not paginated.
  - `/events` also needs `canUseWebhooks`, for reads too.
  - `/account/status` `destinations.status` has no `error` value.
  - Unbound destinations (`sourceIds: []`) forward nothing.
  - The "OpenAPI lags" caveat is gone; OpenAPI now matches MCP one to one.
  - Loop on `hasMore` / `nextCursor`, never on page length.
  - A non-JSON `200` means the route is not shipped.
  - `/contacts/outreach` and `/account/metrics` timeouts are UNVERIFIED.
- **Output bugs:**
  - `cold-email-body`'s reference meter showed 15 of 20 cells for 78/100 (should be 16).
  - `connection-requests` scored /100 with no meter.
  - `preflight`'s Ready example had three checks on one line.
  - `sending-domain-quality` had five marks on one glance line.
  - Five skills had no `### Shape`.
- `crm-analysis` dropped a stale caveat claiming reply subject maps to `os_last_reply_message`. It is `os_last_reply_subject`, as fixed in `2026.09.02.1`.
- Every `../../` link in a skill (the disclaimer, SECURITY, LICENSE) is now an absolute URL. The old links broke once `npx skills add` installed a single skill folder.

### Changed

- **Releases** now promote the CHANGELOG automatically, matching the KingMinos pack. Each CalVer release moves `## Unreleased` under the new tag through a bot PR that merges itself (`scripts/release-changelog-pr.sh`), so `npm run release:apply` is no longer a manual step. Commits from that bot PR never trigger another release. README documents `npx skills update` for refreshing installed skills.
- **Tooling:** replace `scripts/validate_skill_integrity.sh` (bash + Ruby/Python) with a Node validator (`npm run validate`). It reports every problem in one run, emits GitHub annotations, and is covered by fixture tests (`npm test`). The existing checks are ported unchanged. New checks: output contract, score meter, bar geometry, description style, frontmatter spec limits, exact disclaimer text and position, fence-aware links and anchors across all Markdown, links that escape a skill folder, vague tool wildcards, committed secrets, non-doc files under `skills/`, the README skill index, and version bumps against a PR base (`--base`). Content rules start as warnings (`scripts/validate/config.json`).
- **Release tooling:** `release-calver.mjs` is importable and tested. `--dry-run` and `--apply` are mutually exclusive, and the preview prints the full notes. `--apply` promotes `## Unreleased` into the new release section instead of inserting above it. `GITHUB_OUTPUT` uses a random delimiter.
- **CI:** least-privilege `permissions`, SHA-pinned actions with Dependabot, concurrency and timeouts, actionlint, PR version-bump enforcement, a separate weekly external-link check (lychee), annotated release tags, and manual `workflow_dispatch` runs.
- **crm-analysis** (1.2.1): the Close data model now covers Lead-level lookup. Leads can match on a Lead custom field (`lead:cf_*`) as well as on Contact fields, Lead identity fields are filled only when empty, Contacts are reused by email, and email-less social activity can sit on the Lead with no `contact_id`.
- **Docs:** add `CONTRIBUTING.md` and `templates/SKILL.template.md` (not named `SKILL.md`, so skill installers never pick it up); the README and CONVENTIONS point at the new commands. Cut the long-running `Unreleased` section below into `2026.09.02.1`.

## [2026.09.02.1] - 2026-09-02

Rolls up everything shipped from `2026.07.23.0` through `2026.09.02.1`.

### Features

- **preflight / api / sync-monitoring:** prefer OutboundSync MCP (`https://mcp.outboundsync.com/mcp`) when connected; REST + `OUTBOUNDSYNC_API_KEY` remains the fallback. Preflight output contract unchanged.
- Document `GET /blocklists` on the `api` skill (CRM→SEP sync configs). Pause/resync exist as `write` and are listed as not this skill (same as retry/replay).
- Add `GET /contacts/outreach` prior-outreach lookup to the `api` skill (query rules, OR-union, DNC vs reserved blocklists, optional keep/skip only when the user gives a cadence).
- Catch up the `api` skill GET observability map: destination catalog, account metrics, requests/syncs/deliveries (write retry/replay stay listed as not this skill).
- Add `api` Agent Skill — OutboundSync API v1 umbrella (auth, vocabulary, discovery, routing).
- Add `sync-monitoring` Agent Skill — Sync Monitoring Webhooks/events diagnose; mutations only after explicit confirmation.
- Add `omnichannel-campaigns` Agent Skill — email + B2B social sequence planning.
- Add `list-building` Agent Skill — plan or audit prospect-list sourcing across signal, database, and waterfall-enrichment motions (account-free).
- Expand `crm-analysis` with Attio and Close support — note/activity-based, exploratory guidance; HubSpot/Salesforce strict routing unchanged.
- Update `preflight` for Sources vs Sync Monitoring disambiguation and reply-relays advisory.

### Fixed

- **crm-analysis (Salesforce):** remove the embedded space from every Salesforce API name (`OSLast AppUrl__c` → `OSLastAppUrl__c`) across the field dictionary, router contract, question router, and examples — spaced names are invalid, so every Salesforce query built from them would fail.
- **crm-analysis (Salesforce):** regenerate `salesforce_fields.md` from the canonical field set (59 fields across common/email/social) and correct the false "email-only" note — social, sequence-step, and campaign fields are synced to Salesforce.
- **crm-analysis (HubSpot):** map "Last email reply subject" to `os_last_reply_subject` (previously duplicated to `os_last_reply_message`).
- **crm-analysis (Attio):** document the optional structured `outboundsync` engagement object (queryable; `createEngagementEvents`-gated) alongside the default Notes timeline; the prior "no queryable fields" note was absolute.
- **README:** note Attio & Close (beta) in the `crm-analysis` row.
- **sending-domain-quality:** resolve the parked/404 verdict contradiction (now `·` advisory across all three references) and rewrite the DNSBL section so public/open-resolver error codes (`127.255.255.x`) are not misread as blocklist listings.
- **validate_skill_integrity.sh:** force UTF-8 on the Ruby/Python file reads so the documented pre-push command no longer false-fails under a non-UTF-8 (e.g. macOS default) locale.
- **Disclaimer note:** add it to the remaining skills — all 15 now carry it.

### Changed

- Restore the full "Try without installing" list in the README so account-free skills stay discoverable without an OutboundSync account.
- Standardize the disclaimer note across skills; align the `api` description (verb-led) and output-contract wording with pack conventions.
- Remove named third-party practitioners/agencies from `omnichannel-campaigns` in favor of generic industry-pattern framing.
- Replace "LinkedIn" with generic "B2B social networking" terms in `omnichannel-campaigns` (docs surfaces use "social").
- Add a shared score-meter (monospace `█`/`░` bars) to the scorecard skills — `cold-email-body`, `outbound-offer`, `cold-email-subject-lines`, `omnichannel-campaigns`, `list-building` — matching the preflight gauge aesthetic.
- Document skill output conventions in `CONVENTIONS.md` (marks legend, the required score-meter for scoring skills, disclaimer note, frontmatter) so future skills adopt them by default.
- Soften unverified / false-precision performance figures in the copy skills (`cold-email-body`, `cold-email-subject-lines`, `outbound-offer`, `connection-requests`, `sending-domain-quality`) to qualitative/ranges behind the existing directional hedge.
- Add the `No OutboundSync API key.` suffix to every account-free skill's description (pack convention).
- Make `cold-email-body` the sole entry point for complete-email requests; `outbound-offer` and `cold-email-subject-lines` defer to it (removes the three-way trigger overlap).
- `email-authentication`: add a scoped note on the 2024 Google/Yahoo bulk-sender rules (DMARC, one-click List-Unsubscribe / RFC 8058, 0.3% complaint ceiling).
- `sending-domain-quality`: add per-mailbox send-volume and warmup-ramp guidance.
- `api`: document the nested `GET /sources/:id/requests` and `GET /sources/:id/syncs` routes.
- Extend `validate_skill_integrity.sh` with guards: no whitespace in CRM field tokens, disclaimer-note presence on every skill, and SKILL.md relative-link resolution.
- Add `.gitignore`; align the CI checkout pin (`validate.yml` → `actions/checkout@v7`) with the release workflow.
- Bump per-skill versions for all changed skills.

### Security

- Add a reusable write-on-confirm protocol to `SECURITY.md` that any write-capable skill must follow; `sync-monitoring` references it.
- Document multi-skill `OUTBOUNDSYNC_API_KEY` usage and the write-on-confirm protocol for `sync-monitoring`.
