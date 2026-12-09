# P10-R R0 — intake, root causes, ownership

The baseline is `0722351`, which contains P10: candidate `788c670`, report `0206dcd` and guard `d3a9a8d`. The
binding plan is `Labbily-P10-R-Execution-Plan.md`. LTEES now follows the active phase named in
`docs/blueprint/v1.0/ltees-phase.json`. The P10 plan and progress are kept frozen in `P10/`.

## Template library collapse (feedback 1)
I reproduced it in the real settings shell (`/app/settings?section=templates`) using the template fixture, which
gives 34 items. I measured DOM geometry with `getBoundingClientRect` and computed styles; no screenshots were used.

| Viewport | `.tpl-lib-body` columns | Card width | Preview position |
|---|---|---|---|
| 1440 en | `0px 360px 0px 430px` | 2 px | below all cards, y ≈ 7700 |
| 1920 ar | `310px 360px 0px 376px` | 310 px, a single column | below all cards |
| 768 ar | `52px 0px 376px` | 52 px | below all cards |
| 390 en | `0px 0px 294px` | 2 px | below all cards |

**Root cause: a selector collision.** The inbox sender's rule `.tpl-stage {grid-area:stage}` (`workspace.css:570`)
also matches the library preview (`.tpl-stage.tpl-lib-stage`). The library grid has no area named `stage`, so the
browser creates implicit lines named `stage` and places the preview after them. That adds tracks and squeezes the
`minmax(0,1fr)` card column to 0–52 px. The cards keep `min-width:0` and clip their text, so the column holds 34
very narrow cards and the preview drops below them. The draft editor (`.tpl-draft .tpl-stage`) inherits the same
rule.

Earlier tests missed it because they checked item counts and page overflow, not card width.

The fix belongs to R2: scope the area to the sender, and add a regression test on card width and preview position.

## Ownership for R1–R7 (targeted search)
| Area | Code | Styles | API / data |
|---|---|---|---|
| Tokens, components (R1) | `ui-components.js`, `components.js` (V3) | `workspace.css` (51 KB, tokens), `workspace-controls.css` (201 KB, P8 layers), `studio.css`, `service.css` | — |
| Template library (R2) | `template-library.js`, `template-engine.js`, `template-sender.js` | `workspace.css` 540–642 | `/v2/templates`, `/v2/template-favorites`, migration 034 |
| Settings (R3) | `workspace-settings.js` (`settingsGroups`, `?section=` deep links, `visibleSettingsGroups` role filter) | `.settings-shell` grid (sidebar 165–246 px) | existing endpoints per section |
| Lead forms (R4) | new; the admin menu entry `metadata` ("Catalogs, leads and ad reports") is in `route-loader.js:11`, page `meta-data.js` | — | `meta_data` Lead Ads adapter (keep); contact creation + `flow_runtime.on_contact_created(db, tenant, id, source)` (event `contact.created` in `outbox_events` + `contact_created` workflows); next migration `035` |
| Channels (R5) | `channel-directory.js`, `service-channels.js`, `meta-integrations.js`, `studio-directory.js` | `studio.css`, `workspace-controls.css` | `/v2/accounts`, readiness |
| Widget builder (R6) | `wa-widget-builder.js` (drawer), `wa-widget.js` (embed engine) | `workspace-controls.css` | `wa_widget.py`, migration 033 |
| Workflow cards (R7) | `workflows.js` list, `agents.js` list | `workspace-controls.css`, `agents.css` | `flows.py` (`duplicate`), `agent_api.py` |

Constraints carried forward:
- marketing files stay untouched;
- CSP allows no inline styles;
- logical properties for RTL;
- the latest migration is `034`, and new ones are additive only.
