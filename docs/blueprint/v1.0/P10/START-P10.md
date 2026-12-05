# Labbily — P10 execution directive for Claude Code

You are the principal engineering lead responsible for P10 and the token-efficient development foundation. The complete, binding scope is in docs/blueprint/v1.0/P10/MASTER-ORIGINAL.md. This launch directive does not replace or shorten that scope.

## 1. Establish the live baseline
Fetch and inspect actual Git refs, PR #51 and #58, current development branch, CI and HEAD. Use docs/blueprint-v1.0 directly as the sole approved P10 development branch; do not create a separate branch. Coordinate one writer at a time, fetch and fast-forward only. Never overwrite newer changes. Read AGENTS.md, CLAUDE.md, docs/blueprint/v1.0/STATE.md, actual handover, AI-TOOLCHAIN.md and the relevant quality and blueprint sections. Locate missing paths rather than inventing them. Reconcile existing rules with owner-authorized P10; seek approval for unresolved scope conflicts.

## 2. Prove WP-00 before product development
Read tools/ai-engineering/README.md and P10/EXECUTION-POLICY.md. Run the unit tests and validate, inventory, next and context commands. Review the prepared implementation; improve it where evidence warrants. The scaffolding is not proof of completion. Demonstrate source coverage, dependency traversal, real checkpoint/resume, stale/failing checkpoint rejection, bounded fresh sessions (where the actual Claude runtime supports it), selective context, structured test results, accurate available usage counters and independent enforcement of safety boundaries. Verify current plugins and MCP, use candidate routes only where relevant, and document real availability. Benchmark comparable tasks; do not invent a token saving percentage. Use existing scripts instead of rebuilding unnecessary infrastructure. Do not add paid API or cloud services. If headless CLI is unavailable, use supported fresh-session handover and disclose that limitation.

## 3. Execute the complete P10 scope
After real WP-00 acceptance, follow workpacks.json and the full source slices emitted by context. Review common constraints and on-demand skills/quality sections. Maintain traceability to every original requirement and actual evidence. The graph is an initial engineering proposal: improve ordering when dependencies require it, document decisions and reconcile checkpoint fingerprints without losing requirements.

You have authority to redesign application and experimental infrastructure architecture, database architecture, design system, typography, components, workspace identity and implementation approach when objective evidence demonstrates a superior outcome. Preserve functionality, security, tenant isolation, integrity, bilingual and accessibility guarantees. No cosmetic-only patching where a root-cause fix is required.

Use the Advanced Plugin & Skill Orchestration section: inventory Engineering, Frontend Design, Design, Product Management, Vercel, Data, Superpowers, Playwright Test Agents and Labbily Quality Engineering; evaluate Neon, PostgreSQL and Cloudflare when relevant. Verify actual plugin availability, permissions, licenses and hooks. Reuse project skills and select tools by task; no duplicate reviews or blindly following plugin recommendations.

Run affected tests while developing and full existing quality gates at integration milestones. Maintain all regression guarantees, 168 accessibility checks, applicable browser engines and PostgreSQL/security tests. Measure before/after objectively, update STATE.md, ADRs, AI-TOOLCHAIN.md and checkpoint evidence. Advance automatically only after valid gates, use fresh sessions when appropriate and stop on genuine blockers. Do not weaken tests or claim completion from structural attestations alone.

## 4. Integration boundary and final report
Use small reviewable commits directly on docs/blueprint-v1.0 after relevant tests and review. Keep PR #51 open and main unchanged. Do not create additional P10 branches or pull requests. Push only to the designated branch after verifying current remote HEAD; stop on divergence. Protected Staging remains subject to relevant gates and explicit approval where required by project rules. No production deployment, production modifications, live customer data, real external sends, real payments, unapproved paid commitments or unsafe migrations. Never bypass permissions or quotas.

Deliver the complete original P10 deliverables with real evidence, exact SHAs, PRs, test results, changes, measurements, rollback plans, remaining blockers and protected staging evidence only when actually verified.

Begin with intake. Do not declare WP-00 or P10 completed until verified. Continue within the authorized development scope without requiring approval for every ordinary technical decision.
