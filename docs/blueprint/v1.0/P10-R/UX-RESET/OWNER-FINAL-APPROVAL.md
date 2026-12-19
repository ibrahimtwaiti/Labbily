# P10-R / UX reset — owner final approval and closeout

**State: `OWNER_APPROVED_AND_CLOSED`** (owner directive "OWNER FINAL APPROVAL — P10-R / UX RESET CLOSEOUT", 2026-12-12).

## Approved candidate
- The owner approved candidate `df96b19` on branch `docs/blueprint-v1.0`, together with every earlier design and
  functional correction (pilot, U1–U6, R04–R08, R10, R11, R12, R12.1, R12.2).
- Evidence:
  - CI run 48904674619 and Visual evidence 48904674669, both green;
  - protected Preview `dpl_99kXSv66arE4DXcuR6j5ZJoNW34e`;
  - staging schema v37.
- Closeout was taken from remote HEAD `ffaeef6`.

| Area | Decision |
|---|---|
| Workspace density and dimensions | APPROVED |
| Desktop and mobile navigation | APPROVED |
| Setup Hub | APPROVED |
| Design system and typography | APPROVED |
| Attachment experience | APPROVED |
| Removal of the mandatory ClamAV dependency | APPROVED |
| Existing private Cloudflare R2 architecture | APPROVED |

## Closed
- All ten LTEES workpacks in `rollout/workpacks.json` are attested and closed:
  - u1–u6;
  - r11-calendar-account-profile;
  - r12-workspace-density-sidebar-setup;
  - r12-1-compact-density-desktop-nav;
  - r12-2-attachment-experience.
- The earlier P10-R increments (R0–R8) and the UX pilot were already complete.
- The closeout changed documentation only:
  - no application code changed;
  - no completed test was repeated;
  - the approved Preview was not rebuilt and nothing new was deployed.

## Production-readiness requirements (open, not verified)
These do not block closing the development phase. None of them is marked verified.
1. **Live R2 media.**
   - Connect the staging bucket to its environment.
   - Apply the upload rule (CORS) and the `quarantine/` lifecycle rule.
   - Run **Verify file storage**, then an end-to-end upload, send and download.
   - Production then needs its own bucket and scoped key.
2. **Google Calendar.** Configure OAuth (client, consent screen, redirect URI), then verify a live connection and sync.
3. **Permanent production environment.**
   - Production configuration, migrations 022–038 (D3) and the production database endpoint.
   - Merge of PR #51 and production deployment, each by separate owner decision.

## Next phase
**P11** is recorded as the next development phase. It has **not been started**; it needs its own owner directive and
scope. PR #51 stays open, the development branch is preserved, and nothing was merged into `main`, deployed to
production or created as infrastructure.
