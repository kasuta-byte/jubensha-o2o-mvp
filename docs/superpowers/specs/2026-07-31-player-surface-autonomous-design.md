# Player Surface Autonomous Iteration Design

**Goal:** Strengthen the player loop from discovery to conversation: see an actionable session on the home page, discover a relevant community post, accept or enter a car invitation, and communicate clearly in the session group.

## Product Direction

This iteration uses an action-first layout rather than adding independent feeds. The home page continues to prioritize grab and carpool sessions, then introduces a compact community preview that is sourced from real community posts and routes to their details. The message center remains an inbox for invitations and session chats, but adds clear status, timing, and entry affordances. The chat screen becomes a usable group conversation surface with identity context, sender-side alignment, error states, and send protection.

## Homepage

- Add pull-to-refresh, explicit initial/loading/error states, and guarded sorting.
- Keep existing grab and carpool cards as the first action sections.
- Add `communityHighlights` to the existing home feed. It contains the newest local and script community posts for the home city, preserves spoiler flags, and contains only the fields already exposed by the community API.
- Render a two-post community rail after the session sections. A spoiler post does not expose its body; every preview links to the community tab or its detail page.

## Message Center and Chat

- Message center displays pending-invitation count, invitation status, and more useful chat summaries: latest sender identity, message time, and direct entry into the corresponding session.
- Invitation actions are single-flight so accept/reject cannot be submitted twice.
- Chat displays a loading/error state, aligns the current user’s messages separately, includes sender role context and sent time, exposes a direct session entry, keeps a character count, and disables repeat sends while the request is in flight.
- Realtime publications continue to reload chat data; no read-receipt or notification persistence is added in this iteration.

## Boundaries

- No new Prisma models, unread-message counters, push notifications, direct messages, or moderation workflows.
- No changes to payment, car leader, invitation authorization, or role-selection rules.
- Existing warm editorial visual language and all routes remain intact.

## Verification

- Extend the existing home, community, and chat UI checks with source-level acceptance assertions.
- Add backend service/API tests for real home `communityHighlights` data.
- Run frontend type checking, H5 build, every UI smoke check, backend tests/build, and local H5/API checks.
- Maintain an autonomous iteration log that lists implementation decisions, tests, runtime checks, and deferred work.
