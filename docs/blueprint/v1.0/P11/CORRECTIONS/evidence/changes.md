# Technical correction ledger

SHAs and local LTEES report hashes are in progress.json. Synthetic evidence stays private. Final owner review remains open.

## C01

Compared with b4fd601. Sum of raw bytes and per-file gzip level 9 for app, route-loader and analytics, plus route-specific scripts (common unchanged shell excluded). Lifecycle 156254/52852 → 137865/45358 before refresh locking. Overview including dashboard 157397/52869 → 151745/50965. Removed two report-only script loads and two automatic API reads each on lifecycle (service and Messenger) and overview (tickets and service). Cold navigation tests watch the network and assert the old panels are gone. Independent API tests still exercise authorized reads. The CRM panel was on demand. Replaced the obsolete CSAT hash with a filtered conversations destination. Sales keeps role navigation, providers retain their console. Protect busy controls against clicks while applying filters, including CSV export.
