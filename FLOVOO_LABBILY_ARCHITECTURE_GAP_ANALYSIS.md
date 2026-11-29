# Reference comparison and engineering decisions

The owner supplied the interpretation of a Flovoo trace. It recorded 1,203 network requests, 283 RSC requests including 250 prefetches, one application HTML document, 142 upstream API requests, 79 conditional responses and three successful WebSocket connections. The raw HAR and detector export were unavailable. These counts describe that session. They establish neither a traffic budget for Labbily nor the implementation of Flovoo’s servers.

| Observed pattern | Labbily at #41 | Selected change and intended effect | Primary regression risk and check |
|---|---|---|---|
| One application document across tabs | ordinary internal links and shell reconstruction | Intercept same-origin workspace links, preserve chrome, change the outlet. This avoids full bootstrap. | Stale asynchronous completion, broken back/forward or modifier clicks. Exercise history, slow reads and node identity. |
| Route modules and prefetch | most feature scripts loaded in every document | Resolve only the active route and shared dependencies. Warm assets on user intent. | Missing global dependency or excessive speculative traffic. Verify deep links, runtime errors and transferred bytes. |
| Reactive requests | new fetch calls on revisits and after writes | Bound in-memory query results to the current principal and tenant, invalidate affected reads. | Revocation, concurrent writes or cross-role disclosure. Verify server authorization and identity resets. |
| Conditional and immutable caching | static paths can change in place, API broadly no-store | Immutable policy requires byte-addressed public assets. Retain private handling on authenticated and credentialed responses. | Old HTML can reference a previous deploy. Check old paths, headers and failed asset loads. |
| Socket updates | ticket SSE with finite connections | Keep the existing transport and improve its route lifecycle and resynchronization. | Gaps or duplicate sessions after disconnect. Exercise reconnect, scope changes and stream teardown. |
| Hybrid rendering and a separate API | FastAPI, static UI and same-origin REST | Keep existing authentication, OpenAPI and workers. A new application server would duplicate deployment and session boundaries. | Classic-script constraints require explicit ownership and ordered dependencies. |
| Unified components | existing bilingual brand, multiple workspace patterns | Use common functional navigation, icon meanings, local data states and logical layout properties. | Poor mobile hit targets and RTL or keyboard regressions. Check both locales and themes. |

PWA installation, a private RSC protocol, Socket.IO and a matching number of speculative requests are not product acceptance requirements. A new framework or service needs an identified workload the current architecture cannot meet and a reversible migration with measured benefit.
