---
name: labbily-workflow-engineering
description: Labbily automation builder engineering (graph builder, node registry, connection chips, searchable node picker, branches/conditions, typed ports, inspector–canvas sync, undo/redo, graph validation, workflow versions). Use whenever workflows.js, workflow-graph.js, flows.py, graph_runtime.py or node names/labels change, including Arabic labels for nodes.
---
# Labbily workflow engineering
Read first: `docs/blueprint/v1.0/specs/05-automation.md` and `05a-node-catalog.md` (catalogue is the contract), then only the functions you touch in `labbily/static/workflow-graph.js` / `workflows.js`; unit tests in `tests/test_workflow_graph.cjs`, runtime in `labbily/graph_runtime.py`.
- Do not rebuild the engine or change the saved graph schema or node ids. Saved workflows must load and run unchanged: add a test that loads an older saved graph.
- Every edit goes through the graph model so canvas, inspector and undo/redo stay one source of truth; a connection change is one undo step.
- Validate links by port type and direction before committing; refuse cycles where the catalogue forbids them; show translated errors.
- Labels come from one registry keyed by node type (`wait` → «انتظار»); never show the raw type to the user.
- Test: connect/disconnect from inspector and canvas, undo/redo, save and reload, invalid link refused, ar and en.
