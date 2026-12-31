# Sync Monitoring event types

## Active (subscribable)

| Type | When |
| --- | --- |
| `sync.failed` | Source→CRM sync transitions healthy → failing for a source × connection pair; one alert per incident, not per job. Fires on the **first** connection-breaking error (CRM auth, billing, app not installed) and after **3 consecutive** failures for anything else. Update-only misses and a missing sequencer API key never count. Rate limits (429) and CRM 5xx / network errors count only once the event is dropped (`retries_exhausted`), which includes a Salesforce `REQUEST_LIMIT_EXCEEDED`. Other Salesforce 429s, 5xx and network errors are not retried and never count. A Salesforce `INVALID_SESSION_ID` that fails again after a fresh-token retry counts as a connection-breaking `reconnect` error. |
| `sync.recovered` | Previously failing sync starts succeeding again (the next successful sync, not the reconnect itself) |

Empty / omitted `enabledEvents` on create = all **subscribable** active types (not `test.ping`, not reserved).

## `sync.failed` payload

`summary` reads `Sync <sourcePlatform> → <CRM> is failing: <reason>` (friendly CRM name, e.g. `HubSpot`). `data` carries `connectionId`, `crm` (enum, e.g. `HUBSPOT`), `sourceId`, `sourcePlatform`, `consecutiveFailures`, and:

- `reason` — one readable line: emails redacted to `[email]`, at most 240 characters, never raw JSON. Unknown Salesforce errors may show a sanitized `errorCode: message`.
- `remediation` — the fix to relay, with a dashboard and/or docs deep link. Pick the action from its category:

| Category | Cause | Action |
| --- | --- | --- |
| `reconnect` | Auth expired, invalid or revoked tokens, app not installed, Salesforce `INVALID_SESSION_ID` that persists after a fresh-token retry | Reconnect the CRM in the dashboard |
| `billing` | CRM HTTP 402 / plan or storage limit | Upgrade the CRM plan or free capacity |
| `config` | Missing sequencer API key, required field mapping, missing or hidden OutboundSync Salesforce custom field (`OS…__c`), unsupported event; in Salesforce, a validation rule, a missing default record type, a failed flow, a source owner who is a deactivated user, or API access turned off for the integration user | Fix the source or field mapping; for a missing `OS…__c` field, run **Create Fields** in the source settings with the integration user's profile selected. For the Salesforce setup causes, relay `reason`: it names the rule message, object or flow. The fix is in Salesforce (exempt the integration user from the rule or flow, set a default record type on its profile, or turn on **API Enabled**), not a reconnect. For a deactivated owner, reactivate that user in Salesforce or create a new source with an active owner; the owner of an existing source can't be changed |
| `not_found` | Update-only mode and no record matched | Create the CRM record or turn off update-only |
| `rate_limited` | CRM HTTP 429 | Check [automatic retries](#automatic-retries); a sync still `error` after them needs `retry_sync` or support |
| `network_transient` | Provider 5xx, network errors, token-refresh or record lock, a first Salesforce `INVALID_SESSION_ID` (retried once with a fresh token) | Same as `rate_limited` |
| `retries_exhausted` | Automatic retries ran out, Salesforce refused the event at the org's API request limit (`REQUEST_LIMIT_EXCEEDED`, never retried), or Attio / Close / HighLevel / Pipedrive never confirmed the final note or email | For the Salesforce limit, wait until the org has API capacity again (the daily limit frees up over a rolling 24 hours). Check whether the activity is already on the CRM record. If not: `retry_sync` (HubSpot, Salesforce) or OutboundSync support (other CRMs) |
| `unknown` | Unrecognized or internal error | Review recent syncs; contact support if it continues |

The live `remediation` text for `rate_limited` and `network_transient` says "No action needed — the sync will retry automatically." That is only true for the cases in the table below. Neither appears in a `sync.failed` payload: once an event is dropped, the category is `retries_exhausted`.

Full catalog with example strings: https://outboundsync.com/docs/api/v1/#sync-failed-reasons

## Automatic retries

OutboundSync re-queues a failed CRM sync on its own only in these cases. Everything else (for example Salesforce rate limits or 5xx) is logged as an `error` sync and stays that way.

| CRM | Re-queued automatically | Budget |
| --- | --- | --- |
| HubSpot | 429, CRM 5xx, network errors | up to 7 retries, 1–6 min apart |
| Salesforce | Record lock (`UNABLE_TO_LOCK_ROW`) | up to 5 retries, 5–15 s apart |
| Salesforce | Expired session (`INVALID_SESSION_ID`), with a fresh token | 1 retry, 5–15 s later; if it fails again the sync is `reconnect`, counts toward `sync.failed`, and pauses the connection |
| Attio, Close, HighLevel, Pipedrive | 429, CRM 5xx, timeouts, network errors. Not a timeout or 5xx on the final note or email: the CRM may have saved it, so a retry could duplicate it | up to 7 retries over about two hours: the first 1–6 min later, then 2, 4, 8, 16, 30 and 60 min apart; after a 429, seconds apart (CRM `Retry-After`, max 60 s) |

When HubSpot refuses a new contact because another contact already has that email ("already has that value"), the same sync updates the existing contact, with no retry needed.

A sync whose retries run out stays `error`. When a retry succeeds, the original sync changes to `success`. Manual `retry_sync` covers HubSpot and Salesforce only, one sync at a time, with no daily limit, for status `error` or `held`. `retry_source_syncs` (`POST /sources/:sourceId/syncs/retry`, `write`, via the `api` skill's caution list) enqueues that source's recorded errors and held syncs from the last 30 days (warnings skipped) and allows one bulk retry per source per 24 hours. Support can batch-requeue HubSpot and Salesforce syncs.

## Paused syncs

A `reconnect` or `billing` failure pauses CRM sync for that source × connection. Events that arrive while paused are not sent to the CRM: they appear as `error` syncs with message `sync_circuit_open`. Reconnecting the CRM (also after fixing a billing limit) resumes syncing for every source on that connection. Paused events are **not** replayed automatically — after the reconnect, propose `retry_sync` per sync or one `retry_source_syncs` for the source (HubSpot/Salesforce, `write` scope; via the `api` skill's caution list) or point the user to OutboundSync support for a batch requeue.

A source with CRM sync turned off (`syncEnabled: false`) records inbound events as `held`, not `error`. Held is not a failure. Turning sync back on does not send held events; HubSpot and Salesforce held syncs can be retried with `retry_sync` or `retry_source_syncs` once sync is back on.

## Test-only (not subscribable)

| Type | When |
| --- | --- |
| `test.ping` | Only via `POST /webhooks/:id/test` |

## Reserved (subscribe → 400)

Namespace held; not delivered yet:

- `connection.created` / `degraded` / `restored` / `removed`
- `blocklist.*` (including health variants)
- `destination.*` (forward failed/recovered)
- `sync.contact_created` / `sync.company_created` / `sync.duplicate_detected` (record writes; HubSpot and Salesforce connections only)

Always prefer the API error’s list of available types over guessing.
