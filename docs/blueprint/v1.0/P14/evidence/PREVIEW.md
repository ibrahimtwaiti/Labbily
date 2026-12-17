# P14 R2 — visual review preview (Vercel)

Date: 2026-12-17. Status stays `P14_REVIEW_READY`; this preview is for the owner's visual approval only.

## Owner approval and scope
- Owner approved an isolated project `labbily-marketing-preview` in team `ibrahim-pro`, one deployment, marketing files only.
- Owner approved the protected first deployment: Vercel labels a new project's first deployment `production`. It has no custom domain and is behind Vercel Authentication.
- The platform project `labbily` and its settings were not touched. There is no Git link, no environment variables or secrets, no custom domain, and no other deployment.
- Billing was checked before the deployment. Only the existing Pro subscription is billed, and no new charge or plan was needed.

## Deployment
| Item | Value |
|---|---|
| Project | `labbily-marketing-preview` (`prj_ZNeTjpiQre9Ma5TRUcBeUfHHY9ns`), framework none |
| Deployment | `dpl_9PhD23YLyEup6EnFpkoU6mGZ9Jxv`, READY |
| URL | https://labbily-marketing-preview-oedusrfph-ibrahim-pro.vercel.app/ (Arabic), `/en/` (English) |
| Aliases | generated `*.vercel.app` only; domains: none custom |
| Source | `marketing/` at tested candidate `00c58bd` (unchanged since); 28 files, generated pages + assets; `open-graph.png` and `design-system/MASTER.md` left out (not referenced by any page) |

## Verification
| Check | Result |
|---|---|
| Protection | `ssoProtection: all`, no password. Anonymous requests to `/`, `/en/`, `/robots.txt` and CSS get a 302 to Vercel sign-in |
| noindex | every page has `<meta name="robots" content="noindex,nofollow">`; `robots.txt` is `Disallow: /`; Vercel adds `x-robots-tag: noindex` |
| Integrity | all 28 served files match the repo SHA-1 (28/28) |
| Pages | 10 pages (AR `/`, features, channels, pricing, about; same under `/en/`) × iPhone 13 emulation (Chromium) and 1440×900 desktop: 20/20 pass (HTTP 200, `lang`/`dir` correct, fonts loaded, no horizontal overflow, no console or network errors) |
| Interactions | mobile menu opens (`aria-expanded=true`); module tour switches to Reports |
| Links | 10/10 internal links return 200 |
| Fonts | Tajawal (Arabic range) and Inter (Latin) both load on AR and EN pages |

Not run again: the full Playwright, axe and Lighthouse suites (no marketing change since `00c58bd`; R2 results stand). WebKit was not available in this container, so the mobile pass used Chromium device emulation. Earlier R2 runs covered WebKit.

## Access
The URL requires a Vercel sign-in with access to team `ibrahim-pro`. A temporary share link (23 h) was used for testing. It is not recorded here.

## Tooling note
A narrow, temporary policy-guard exception (`99ea4b2`) allowed only these Vercel calls. It was removed once the preview was verified, and `tools/ai-engineering/policy_guard.py` and `tests/test_ltees.py` are back to their earlier content.

## R3 preview (2026-12-17)
A second deployment on the same project, without changing R2: `dpl_CMmjgDW7BFtVr3PLcQoZamkzeCvM`, target preview, READY, at `https://labbily-marketing-preview-bv6mlz0ad-ibrahim-pro.vercel.app/` (EN `/en/`). It has the same 28-file rule, and every SHA-1 equals the committed file. All 10 pages plus `/design-system/` and `/robots.txt` return 200 with `x-robots-tag: noindex`. Project SSO protection is `all`. The anonymous check could not be made from this session (host not on its network allowlist). The temporary guard exception was added in `ab851c1` and removed in `22cc09b`. Details: `../R3/R3.10.md`.
