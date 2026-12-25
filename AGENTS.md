## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

## Soulcuts graph workflow

- If `graphify` is not on PATH, use `/Users/markgarnicev/.local/bin/graphify`.
- Open the local Obsidian vault at `graphify-out/obsidian/`.
- After a release or a broad cross-repo change, run `/Users/markgarnicev/sc/sc-spellbook/scripts/graphify-sync.sh release` from any shell.
- During development, query graph context before wide source searches: `graphify query "<question>"`, `graphify explain "<node>"`, or `graphify path "<A>" "<B>"`.

## Reuse existing UI first

- Before creating or changing UI, read the target app’s `AGENTS.md` and UI guide when present. List its existing base components with `rg --files apps/<app>/components -g 'Base*.vue'`. Check the live list even for small changes to existing screens.
- Search the same app for a domain component, registered modal and a nearby screen that already handle the interaction. Read their props, events, slots and usage before choosing an implementation.
- Reuse the existing component first. If a variant is missing, prefer a backward-compatible prop or slot. Only add a component when existing ones cannot cover the requirement. Explain the gap and follow the app's exception rules.
- For backoffice, consult [the component guide](apps/backoffice/UI_FOUNDATION.md#base-components) and [local instructions](apps/backoffice/AGENTS.md). Use `BaseFilterPanel` even for a single filter, `BaseTable` for tables, and the existing modal registry for dialogs. Use `ProductPreviewLink` and `product.details` for product previews.

## App-local implementation policy

- Do not extract components, styles, animations, composables, utilities, or other implementation details into shared packages or common folders unless the user explicitly requests that extraction.
- By default, keep new functionality local to the app being changed.
- When another app needs the same functionality, copy and adapt the implementation locally, even if that introduces duplication.
- Move duplicated functionality into a shared location only after the user explicitly asks for it.
