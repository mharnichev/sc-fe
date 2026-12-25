# Backoffice UI

These rules apply to every change under `apps/backoffice`, including mobile layouts and modal content.

- Read `UI_FOUNDATION.md` and inspect the relevant `components/Base*.vue` APIs before editing UI.
- Always use the existing Base components. Use BaseButton for actions (including button-like links with `to`), BaseSelect with `options` for selects, BaseTable for tables, BaseTabs or BaseSegmentedControl for view switches, BaseBadge for statuses, BaseCard for surfaces, BaseNotice for alerts, BaseLoader for loading and BaseEmptyState for empty results.
- Never use native HTML controls in feature code. Never opt into `BaseSelect native`. In dialogs use `inline-menu`. Use ordinary links for text navigation.
- Never recreate a Base control with HTML, utility classes, copied `base-*` classes or an unstyled button. Use the component's supported variants and public props. Do not override Base internals with `:deep()`. Use semantic theme tokens.
- Use the global modal registry in `utils/modal-registry.ts`. Reuse the registered dialog and its focus, keyboard and dismissal behavior. Do not mount a second local dialog.
- Reuse existing components first. If functionality is missing, discuss extending the existing component with the user before changing its API. Only create a new UI component at the user's explicit request. Keep approved changes app-local.
- Before finishing, audit every changed template against these rules, including loading, empty, error, disabled and permission states. Verify keyboard focus and narrow screens. Run `pnpm --filter @apps/backoffice check:ui` from the repo root (pass a base SHA to check a branch). The CI check detects common violations. It cannot verify user approval or replace this review.
