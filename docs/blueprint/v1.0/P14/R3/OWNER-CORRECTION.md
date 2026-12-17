# P14 R3: final owner correction (2026-12-17)

The owner approved the R3 design visually, with one correction: remove the motion button and let the motion loop on its own. This is a correction inside R3, not a new revision. Colours, copy, layouts, identity and the existing motions are unchanged except where listed.

| # | Request | Done |
|---|---|---|
| 1 | Remove the pause/play button (AR, EN, every size) | The hero button and its styles are gone (`home.mjs`, `site.css`). The design-system sample of it is gone too. No pause/play control is visible in any layout. |
| 2 | Automatic, infinite loop | Unchanged engine: hero scenario A → B → A without a reload. Scenes are CSS `infinite`. |
| 3 | Start when the element enters the viewport | Hero and scenes now start at the first visible pixel (`IntersectionObserver` threshold 0, was 0.15 and 0.2). |
| 4 | Stop fully off screen or in a hidden tab, resume on return | Hero: unchanged, and it keeps the remaining beat time. Scenes now also stop in a hidden tab (`visibilitychange`). |
| 5 | Never stop on hover, mouse move, click or cycle end | No such handler existed. This is now covered by a test with the pointer on the stage, clicks and two cycle ends. |
| 6 | Keep pointer and scroll interactions | Unchanged (pointer light, tilt and magnetic call to action; scroll-driven story). Existing tests pass. |
| 7 | Smooth loop, no flash or jump | One real jump was fixed: `sc-fade-out` ended at 0.4 and restarted at 1, so it now fades back before the loop. A test now checks every infinite animation's first and last frame, with a documented list of differences that cannot be seen at the loop point. The hero continues from its baked frame, as before. |
| 8 | Reduced motion, WCAG 2.2.2, a non-visible alternative | `prefers-reduced-motion` shows one complete still frame and hides the control. For 2.2.2 (moving content over 5 s, in parallel with other content), a **keyboard control** sits beside the skip link: off screen at rest and shown only while focused, like the skip link. It is reached with Tab, Tab from the top of the home page. It pauses the hero, scenes and ambient light, and the choice is stored in `localStorage` (`labbily-motion`) for later visits. |

## WCAG 2.2.2 note
- **Meets 2.2.2:** keyboard and screen-reader users reach the control as the second item in the page, before any content. People who set "reduce motion" in their system get no motion at all.
- **Limit:** a mouse-only user without a system "reduce motion" setting has no on-screen pause control. That is the owner's choice of no visible control. The motion stays decorative (aria-hidden, described in text) and stops whenever it is off screen.

## Verification (affected tests only)
- **New tests in `motion.spec.cjs`, 8 in all:**
  - no motion control in the design (AR/EN × 1440/390);
  - the keyboard control pauses and remembers;
  - pointer, clicks and cycle ends never stop the loop;
  - the first visible pixel starts the hero, and only fully out stops it;
  - scenes follow the same viewport rule and stop in a hidden tab;
  - loop frames are seamless.
  
  All 8 fail on the previous code and pass on the new code.
- **Repeats:** the new tests passed 36/36 per engine (3 repeats) on Chromium, Firefox and WebKit.
- **Affected specs:** `motion`, `pricing`, `design-system`, `components` and `a11y` (axe, all pages): 61/61 on Chromium. `motion` and `pricing` also ran on Firefox and WebKit. Two new tests first failed there, and only in the tests: smooth page scrolling, and two extra keyframe properties those engines list. Both were fixed in the tests, and they pass.
- **Not re-run:** the full suite and Lighthouse. The change removes markup and adds about 10 lines of script, and no layout changed.

## Preview
Pending. Updating `labbily-marketing-preview` needs the same temporary policy-guard exception as `ab851c1` (upload and one deployment only, removed afterwards), and reopening it needs the owner's approval in this session. Until then, the R3 preview (`dpl_CMmjgDW7BFtVr3PLcQoZamkzeCvM`) still shows the version with the button. Local screenshots of the corrected hero and of the focused keyboard control are in `qa-reports/p14-r3/correction/` (outside Git).
