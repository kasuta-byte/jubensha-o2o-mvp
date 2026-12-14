# Social UI implementation plan

> Use superpowers:subagent-driven-development for independent page groups and frontend-app-builder for visual verification.

**Goal:** Apply the approved warm white and rose UI to the existing uni-app, including all registered subpages.

**Architecture:** Keep business APIs and flows. Use semantic colors with compatibility aliases for existing tokens; replace conflicting page styles. Use real existing data in revised layouts. Work in the current checkout because it contains the user's active uncommitted features.

**Reference:** `docs/ui-layout-preview-2026-10-10.html` and `docs/superpowers/specs/2026-10-10-social-ui-review-proposal.md`.

- [ ] Global: App.vue, uni.scss, pages.json. Unify typography, panels, navigation, inputs and button contrast; provide tab icons compatible with Android.
- [ ] Home/profile: place at most two usable sessions before community, add script rail; merchant sessions before scripts and DM. Compact profile header and preserve actual account controls and orders.
- [ ] Community/messages: readable single-column discussion; compact headers; actionable invitations first, real conversations clearly grouped without empty-panel clutter. Preserve all actions.
- [ ] Subpages: login, detail, search, library, merchant publishing, order, car group, community editor/detail/favorites, friends, private/group chat, profile settings. Match the same palette and input/selection styles.
- [ ] Verify: existing UI checks, type-check, H5 build. Run real dev services and inspect player, merchant and representative subpages in Playwright at mobile widths. Check page errors, overflow, text contrast, and navigational actions. Do not reseed or delete database records.
- [ ] Review changes and document actual coverage, limitations and verification. Leave the running preview available to the user; no commit or push requested.
