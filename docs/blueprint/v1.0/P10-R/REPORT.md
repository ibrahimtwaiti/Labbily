# P10-R — report (R0–R8)

P10-R is the owner-approved corrective increment before P11 (`Labbily-P10-R-Execution-Plan.md`). Work went straight to
`docs/blueprint-v1.0` with LTEES checkpoints (`P10-R/progress.json`). PR #51 stays open. Nothing was merged, released or
changed in production. P11 has not started. Closed 2026-12-12 as `OWNER_APPROVED_AND_CLOSED` with the UX reset (`UX-RESET/OWNER-FINAL-APPROVAL.md`).

## Delivered (one LTEES checkpoint per workpack)
| WP | Owner feedback | Result | Checkpoint (gate report) |
|---|---|---|---|
| R0 | all | Intake and root causes (`INTAKE.md`). The template library collapsed to a 0–52 px column because the sender's `.tpl-stage {grid-area:stage}` also matched the library preview. | `96e8b41` (r0: Python 38) |
| R1 | 7 dated look | Cool neutral surfaces, one deep-teal accent, slate-blue for AI, light and dark tokens, a compact status chip, superseded rules removed (`DESIGN.md`). | `f2599c4` (full Chromium selection 170 + 2 fixed, retest 4/4) |
| R2 | 1 templates | Responsive card grid with inline header, body, footer, buttons and variables previews; filters, counts, favourites and use-as-draft kept. | `74a297a` (Chromium 183, Node 3) |
| R3 | 2 settings | Settings overview with search, breadcrumb and group tabs; Meta catalogue moved under Integrations. | `ca2e84f` (Chromium 191, Node 6) |
| R4 | 3 Lead Forms | Migration 035 (forms, versions, submissions). Five-step resumable wizard: source, sample capture, field and answer mapping, settings, validated activation. Public ingestion: server-derived tenant, revocable URL key or sealed server secret, size and rate limits, idempotency and dedup (`LEAD-FORMS.md`). | `fe0cf80` (Python 465, Chromium 197) |
| R5 | 4 channels | Channels, site tools and integrations in three groups. Cards carry brand marks and connected, needs-attention, waiting-for-provider, off and unavailable states. Unavailable services have no connect action. | `d728e13` (Chromium 204) |
| R6 | 5 widget | The WhatsApp button builder is its own Settings page, with a jump list, sticky preview and save bar, and validation. The phone field is required, optional or off, enforced by the server; saved widgets stay required. Auto-open fires once per visit, and the same renderer drives preview and embed. | `ef5d3a3` (Python 393, Chromium 206) |
| R7 | 6 cards | Workflow and agent cards: titles clamp to two lines, compact state chip, footer row, Open as the primary action. | `1d56c5e` (Chromium 213) |

## R8 final gate
- **Candidate `b0525c1`:** CI green in all nine checks: scope, acceptance, postgres, accessibility, browser,
  chromium-desktop, firefox-tablet, webkit-mobile, evidence.
- **Two CI findings on the way:**
  - The WebKit job stopped at Playwright's 18-minute whole-suite budget with 0 failed (QUALITY-AUDIT row 19).
    - An A/B on one machine showed no code slowdown.
    - The budget is now 25 min and the job limit 30 min.
    - The 30 s per-test timeout is unchanged.
  - One Firefox failure on `1d56c5e`: the public password-reset form never appeared, a 30 s hang on a page P10-R did not change.
    - The CI artifact host is blocked here, and Firefox is not installed locally, so it was not reproduced.
    - It passed on `ef5d3a3` and on the candidate. Recorded as an unexplained one-off.
- **Staging database** (`labbily_p9_preview`, project `wasla-v2-staging`):
  - Migration 035 applied once, in one transaction: v33 → v34, 128 → 131 tables, 8 indexes on the new tables.
  - `labbily_p9_runtime` has DML only on the three tables, with no superuser, create-role or create-database rights.
- **Authorization record:** `P10/staging-authorization.json` (`9a0d188`) names `b0525c1`.
  - The policy guard allowed only that project, branch, SHA and the preview target, with green CI.
- **Protected Preview** `dpl_AE1vMSKXgJ4Te3X3hBsqyRm47nVw`:
  - READY; commit `b0525c1`, ref `docs/blueprint-v1.0`, target preview.
  - Only the branch alias; production domains unchanged; SSO protection on.
  - URL given in chat only.
- **Verified without signing in:**
  - `/api/health/ready` → 200 (`2.0.0-rc.4`, database round trip in `Server-Timing`).
  - CSP, HSTS, `noindex` and `X-Frame-Options DENY` present.
  - Signed out, `/api/v2/lead-forms` → 401; `/app/inbox` → 200.
  - Served hashes of `lead-forms`, `channel-directory`, `wa-widget-builder`, `wa-widget`, `studio-directory` and `workspace.css` equal the candidate's.
  - The deployment's database session is `labbily_p9_runtime` on `labbily_p9_preview` (`pg_stat_activity`).
  - No runtime errors on this deployment. The only error group in the project belongs to an older deployment whose
    production database endpoint is disabled (`OPERATIONS-OBSERVATIONS.md`).
- **Security:** reviewed by hand, because `/security-review` needs `origin/HEAD`, which is absent here. No findings.
  - R4 ingestion and admin routes; negative tests cover cross-tenant, role, rotation, duplicate and oversize cases.
  - R5 account endpoints: sales and reader get 403; other tenants are isolated.
  - R6 public lead route: origin check and rate limit run before any write; a visit without a number writes only a counter.

## PENDING_OWNER_ACCEPTANCE
The signed-in journeys need a session behind SSO, and a protection bypass stays denied, so they are not run from this
session. The owner runs them on the Preview, with the synthetic demo users:
1. Workspace look in light and dark, Arabic and English (R1).
2. Template library: several cards, filters, favourites, use as a draft (R2).
3. Settings search, breadcrumb and group tabs; Meta catalogue under Integrations (R3).
4. Lead Forms (R4):
   - create a form, leave mid-wizard and resume;
   - capture a sample and map it;
   - activate;
   - post one HTML and one JSON submission, then a duplicate;
   - rotate the key.
5. Channels page: states and the absence of connect buttons on unavailable services (R5).
6. WhatsApp button builder (R6):
   - create and edit;
   - set the phone field to optional and to off;
   - set auto-open.
7. Workflow and agent cards with long names; duplicate and open (R7).
8. A cross-tenant check with `demo-isolation`.

## Limits and follow-ups
- Lead Forms has no feature-catalogue row; `P10/GAP-MATRIX.md` records it as an addition.
- Production migrations 022–035 and any production deployment remain owner release decisions. This adds 035 to the
  022–034 already listed (D3).
- Optional follow-ups from P10 are unchanged (`STATE.md`, Next).
