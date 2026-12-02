# Roadmap — proposed order, not approval to execute

## 29 November workspace transformation

Review #43 with the testing and performance reports. After approved base merges, reconcile #41 and #42 history, rerun the candidate checks, and use the release plan for staging and rollback. Prioritize any failed measured budget, real hosted CPU and concurrency measurements, accessibility review and approved external-provider journeys. [Current roadmap](../../LABBILY_IMPLEMENTATION_ROADMAP.md) · [Release gates](../../LABBILY_DEPLOYMENT_READINESS.md)

## Earlier record

## P0 — candidate acceptance

The accepted intake, synchronized API, drift regression, release notes, traceability matrix, isolated database upgrade/restore, and read-only confirmation of schema 18 in the dedicated staging project are complete.
1. The authorized preview health check passed. Complete authenticated user journeys and confirm the effective Neon binding.
2. Review the two-language experience, shared provider sign-in and campaign-planning scope with the owner.
3. Review the separate PRs and the owner-controlled migration and rollback sequence in the [technical readiness report](V13_TECHNICAL_READINESS_AR.md).
## P1: operating gates before pilot
- Meta eligible sandbox/test account: complete official signup, actual incoming/outgoing, status and template sync, token renewal/disconnect; all scopes reviewed. Enable no unapproved channel.
- Validate economical OpenAI model availability and cost: benchmark realistic Arabic/English customer inquiries, RAG accuracy, hallucination, prompt injection, handoff, tool approvals, latency and token budget; set policy/quotas per tenant. Live testing only with permission.
- Verify permanent SMTP, scanning, worker schedule, alert delivery, actual R2 restore, retention/deletion ledger, cost under representative traffic, queue age and Vercel CPU. Confirm isolated staging and production boundaries.
- Resolve legal entity/DPA, PDPL transfer, taxes and commercial approval; no real billing until authorized.
## P2: scale and experience
Use representative workload and tenant isolation regression to prioritize pagination, indexes, caching, queue throughput and realtime efficiency; budget alerts; observability; advanced CRM/campaign and workflows only after focused scope signoff. Marketing cinematic transformation to be separately reconciled with accepted identity and performance. No unnecessary infrastructure rewrite.
## Definition of done
Code, tests, exact commit, reproducible evidence, documented exceptions and approval. Track owner decisions distinctly from proposals; keep knowledge base current.
