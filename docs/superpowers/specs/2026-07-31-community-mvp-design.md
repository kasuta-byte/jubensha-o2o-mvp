# Community MVP Design

## Goal

Build a community for emotional-script players that combines local game planning and script discussion. Players, merchants, and DMs can publish image-and-text posts, interact with posts, and move from a local-game post into an existing session or carpool flow.

## Scope

The first release contains:

- Two community feeds: `同城组局` and `剧本讨论`.
- Authenticated publishing for player, merchant, and DM accounts.
- Posts with title, body, up to nine images, topics, city, author identity, optional linked session, and a spoiler level.
- Spoiler levels `no_spoiler` and `spoiler`; spoiler posts conceal their body and images until an explicit user action.
- Post detail, chronological comments, likes, favorites, and one report action per user and post.
- A personal favorites list.
- Server-side publishing of feed, post, and interaction updates through the existing Centrifugo integration.

The first release excludes follows, direct messages, recommendation ranking, nested comment replies, image moderation providers, and a merchant moderation console.

## User Experience

The community tab opens on a two-option segmented filter with `同城组局` selected by default. A local-game post displays city, date or linked session state, author role tag, topic labels, and a direct entry button when it links to an active session. Script-discussion posts foreground the script title and emotional topic labels.

The publishing page requires a channel, title, body, and spoiler level. It lets the user choose up to nine images, add up to five topics, set a city, and optionally attach an existing session. Selecting `含剧透` shows a clear confirmation before publishing. Merchant and DM authors receive their existing verified role label.

Post cards show image previews, counts for likes, comments, and favorites, plus compact actions. A spoiler card shows its author, title, topics, and counts but hides the body and images. The post detail page contains the full content after the reader elects to reveal it, followed by a flat chronological comment list and an input for a new comment.

## Data Model

Add the following persisted entities to both `RuntimeState` and Prisma:

- `CommunityPost`: `id`, `authorUserId`, `channel`, `title`, `body`, `images`, `topics`, `city`, `spoilerLevel`, optional `sessionId`, `createdAt`, `updatedAt`.
- `CommunityComment`: `id`, `postId`, `authorUserId`, `content`, `createdAt`.
- `CommunityLike`: unique `postId` and `userId`.
- `CommunityFavorite`: unique `postId` and `userId`.
- `CommunityReport`: unique `postId` and `reporterUserId`, with a constrained reason and `createdAt`.

Posts derive author nickname, level, and verified role from `UserProfile`; these values are not duplicated in the post table. Feed and detail view models return interaction counts and the current viewer's `liked`, `favorited`, and `reported` flags.

Images are stored as locally served URLs in development. The service owns an upload abstraction so the local filesystem implementation can later be replaced with object storage without changing post APIs.

## API And Authorization

- `GET /api/community/posts`: accepts channel, city, page, pageSize, and optional userId.
- `GET /api/community/posts/:id`: accepts optional userId and returns one post with comments.
- `POST /api/community/posts`: requires `authorUserId` and validates all post fields.
- `POST /api/community/uploads`: accepts multipart image files for authenticated users and returns URLs.
- `POST /api/community/posts/:id/likes`: toggles the caller's like.
- `POST /api/community/posts/:id/favorites`: toggles the caller's favorite.
- `GET /api/community/favorites?userId=...`: returns the caller's favorites.
- `POST /api/community/posts/:id/comments`: creates a comment for an authenticated user.
- `POST /api/community/posts/:id/reports`: creates the caller's single report.

Every write validates that the supplied user exists. A post can be edited only by its author; post deletion and editorial moderation are deliberately deferred. Reports accept a fixed reason set and return the existing report if the user repeats the action.

## Real-Time Flow

Use a `community:feed` channel for new posts and interaction count changes, and `community:post:<postId>` for detail-page comments and actions. The backend issues subscription tokens only for these read-only channels. After every post, comment, like, favorite, or report write, Fastify publishes a minimal event. The feed reloads its current filter and the detail page reloads its post after receiving a relevant event.

The Centrifugo configuration receives a `community` namespace with client subscription enabled but client publishing disabled. Server-issued subscription JWTs remain the authorization boundary.

## Validation And Failure Handling

- Title: 2 to 60 characters; body: 10 to 2,000 characters; comments: 1 to 300 characters.
- Posts allow at most nine image URLs and five topics; each topic is normalized, trimmed, and capped at 16 characters.
- Uploads accept JPEG, PNG, and WebP only and enforce a five-megabyte file limit.
- Invalid image, missing session, unauthorized attachment, duplicated report, and malformed spoiler state return a 400 business error without mutating state.
- Image-upload failure preserves the drafted text and displays a retry action; post publishing remains disabled while an upload is in progress.
- Centrifugo publication failure remains non-fatal, matching the existing chat and car-event behavior; normal API responses still complete.

## Testing

- Backend service tests cover post creation, spoiler validation, channel filtering, linked-session validation, like and favorite toggles, one-report behavior, and comment ordering.
- API tests cover invalid requests, author identity, favorite listing, and community subscription authorization.
- Prisma store tests verify a post graph survives save and reload.
- Frontend smoke checks verify the community feed, spoiler concealment, publishing controls, interaction actions, and favorite navigation exist in the uni-app source.
- Manual browser testing uses two users to verify a created post, comment, and like refresh the subscribed feed and post detail.

## Delivery Order

1. Add runtime types, Prisma schema, state-store mapping, seed posts, and service logic.
2. Add APIs, local image storage, and real-time community channels.
3. Build feed, create-post, post-detail, and favorites pages in the existing uni-app visual language.
4. Add tests, run migration and seed data, then verify two-user real-time behavior.
