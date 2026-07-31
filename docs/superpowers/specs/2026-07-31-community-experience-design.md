# Community Experience Enhancement Design

**Goal:** Complete the first community interaction loop so players can discover, publish, discuss, and revisit posts without ambiguous loading or duplicate actions.

## Scope

- The community feed keeps the two existing channels: same-city group planning and script discussion.
- Feed loading uses the existing `page`, `pageSize`, `total`, and `hasMore` API fields. Pull-to-refresh resets the current channel; reaching the bottom loads the next page.
- Feed and detail screens expose explicit loading, empty, error, retry, and in-flight action states.
- Like and favorite actions are single-flight per post. Failures show a toast and leave the previous state unchanged.
- Detail comments append the returned comment immediately, clear the composer, show a character count, and prevent duplicate submission.
- Post creation shows title/body counters, validates the required fields before the request, supports removing selected images, and prevents duplicate publishing.
- Existing spoiler confirmation, linked session selection, reporting, realtime refresh, and backend persistence remain unchanged.

## Boundaries

- No new database tables or backend endpoints are required.
- No nested replies, follows, private messages, recommendation ranking, or moderation console are included.
- The current local development auth model and `BASE_URL` are preserved.

## Data Flow

1. The feed requests page one for the selected channel and city.
2. Pull-to-refresh replaces the list and resets the page; bottom loading appends only when `hasMore` is true.
3. A realtime publication triggers a refresh of page one while preserving the current channel.
4. Detail actions update local state from the API response. New comments append the API response instead of reloading the whole page.
5. The create page uploads images first, then publishes the post with the resulting URLs.

## Error Handling

- A failed initial load renders a retry action instead of an empty-state message.
- A failed next-page request keeps already loaded posts and exposes a retry footer.
- Action failures restore the previous UI state and show the server error.
- Validation errors are shown before network requests.
- Empty states remain channel-specific and keep a clear publish action.

## Verification

- Extend the community UI smoke test to assert pagination, retry, comment, and image-removal hooks.
- Run `npm run type-check`, `npm run build:h5`, and all existing frontend smoke tests.
- Run backend service/API/build tests to ensure the unchanged community contracts remain valid.
- Open the local H5 demo and verify both channels, refresh/load-more states, detail comments, and publish form behavior.
