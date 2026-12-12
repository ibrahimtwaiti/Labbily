# Technical correction ledger

SHAs and local LTEES report hashes are in progress.json. Synthetic evidence stays private. Final owner review remains open.

## C01

Compared with b4fd601. Sum of raw bytes and per-file gzip level 9 for app, route-loader and analytics, plus route-specific scripts (common unchanged shell excluded). Lifecycle 156254/52852 → 137865/45358 before refresh locking. Overview including dashboard 157397/52869 → 151745/50965. Removed two report-only script loads and two automatic API reads each on lifecycle (service and Messenger) and overview (tickets and service). Cold navigation tests watch the network and assert the old panels are gone. Independent API tests still exercise authorized reads. The CRM panel was on demand. Replaced the obsolete CSAT hash with a filtered conversations destination. Sales keeps role navigation, providers retain their console. Protect busy controls against clicks while applying filters, including CSV export.

## C02

Retain route-lazy native SVG and HTML. No extra license, package, remote font or runtime. Chart.js (MIT) has tree-shakable canvas controllers but would still need an HTML keyboard and RTL data layer. ECharts (Apache 2.0) offers SVG, canvas and more layouts with a larger module surface and additional localization and accessibility integration. Neither was installed or benchmarked. Native geometry keeps exact discrete observations, null breaks and calendar direction under our control, at the cost of owning scale, collision and input tests. A single path per series replaces per-point circles. HTML rows are materialized on disclosure. Axis, legend and keyboard controls remain DOM text. Area starts at zero. Donuts require an exhaustive partition with positive total. The table includes hidden series.

## C03

At a433330 the AR edge reproducer inside a 60×55 scrollport failed the bounds / center hit test. Absolute positioning, nowrap inheritance and a local stacking context trapped the explanation. The chart had no floating overlay. Promote both through the existing R12.3 labbilyFloat, keeping the trigger and description in the original DOM. Remove the mobile fixed override. Test all four corners with both directions, resize, scroll, outside dismissal, touch, focus retention and Escape. Private before/after captures from the synthetic fixture in qa-reports/c03-before and c03-after. Chart values also remain available on the slider and data table.

## C04

Executive and operations distinguish ticket creation, distinct first closure in the window, active inventory and its waiting subset. Closure durations start at creation. The SLA uses configured business minutes. Team ranking is admin-only, based on current team. Report links preserve date, channel and compatible user ID with event attribution disclosed. Team names are not a report filter. Comparisons require two complete local periods and adequate history. The CRM denominator is exactly the lifecycle entry set. Pending excludes both terminal outcomes. New contacts use creation facts. Growth by entry day counts the subsequent outcome within this window. Historical team conversion and reasons are unavailable without attribution facts. Display recorded owner wins and archive duration instead. Automation compares recorded runs, separates handoff runs from distinct tickets, excludes cancellations from success, and makes no resolution inference. Layout saves use the existing tenant/member revision check. No migration or new dependency.
