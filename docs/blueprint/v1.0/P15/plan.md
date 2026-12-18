# P15 plan

The audit was taken on 2026-12-18 at `1b160ce`. "Before" screenshots are in `qa-reports/p15-audit/`, which is local and not committed.

| Workpack | Screen | Audit finding | Change | 21st reference |
|---|---|---|---|---|
| P15.1 | Inbox | Placeholder owner icon on every row; long dates cut names; composer opens as a full-yellow note with the mention row always open (~110px); closed-window warning hidden in grey strip text; follow-up state not in the header | Compact row time (clock / yesterday / d·m); owner chip only when assigned; tone chips in the status strip; follow-up chip in the header opening its card; window notice inside the composer with "Send a template"; mention as an on-demand tool; calm note mode | [Support Inbox 48048](https://21st.dev/@infiniterraetincelle/components/support-inbox), [Chat Composer 43173](https://21st.dev/@iamtoribryan/components/chat-composer) |
| P15.2 | Channels | Three card styles; Zernio section below integrations | Directory as framed lists of rows (one row per app); simulation group directly under messaging channels, with the usage entry in its header; connected rows show account names; the usage drawer opens with a month summary (budget and message quota bars) | Chosen by Claude on the owner's instruction («اختار الأفضل والذي يتناسب مع هوية الموقع التسويقي»): [Integrations 02](https://21st.dev/@shadcnui-blocks/components/integrations-02) (rows and hairlines, as the marketing site uses only hairlines and cards only for real sets), [Account Card](https://21st.dev/@kokonutd/components/kokonut-account-card), [Usage Dashboard](https://21st.dev/@mohammadshehadeh/components/usage-dashboard). Built from the gallery structure; the code was not fetched because the daily free limit was used |
| P15.3 | Workflows and follow-ups | Empty page with no start; follow-up drawer is one long form | Starting templates and a stepped follow-up editor | `find` at the start of the workpack |
| P15.4 | Dashboard and reports | "—" values with no reason | Empty and partial states that say why | `find` at the start of the workpack |
| P15.5 | Contacts and settings | About 230px of filters before the first contact on mobile; empty space at 1440 | Collapsed filters; settings layout | `find` at the start of the workpack |

Constraints kept on purpose:
- The list stays 248px and the view dropdown stays, because of the density tests approved by the owner (`r12-density.spec.cjs`).
- `.thread-status` keeps the single retry button, because of P13 delay tests.

Deferred items:
- **P13 session: `tests/browser/p13-baseline.spec.cjs:5` (known flaky).** One probe on 2026-12-18 found the mechanism.
  - The test presses Enter on the emoji `summary` three times.
  - When the emoji chunks load fast, the picker moves focus to its search box after the first Enter, which is intended accessibility behaviour.
  - The second Enter then lands in the search box and picks an emoji; the third Enter closes the popover.
  - So the result depends on chunk load timing: 0/12 failures on `1b160ce` and 3/16 on P15.1 in one local run, the same symptom as CI runs 50128238315 and 50167377731.
  - Fix in the test: wait for the picker search before the next key, or refocus the summary before each press. The test is a P13 file, so P15 leaves it unchanged.
