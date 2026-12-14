# Public Player Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add editable player identity, avatar, play preferences, notification/privacy settings, and a safe public profile surface.

**Architecture:** Extend the existing `UserProfile` runtime state and Prisma `User` model with profile/preferences fields. Expose separate private update and public read service methods, keeping orders, phone, login data, and private chats out of the public response. Build focused uni-app pages that update the existing Pinia profile state through the API.

**Tech Stack:** Fastify, Zod, Prisma/PostgreSQL, Vue 3, uni-app, TypeScript.

---

### Task 1: Add profile data contracts and persistence fields

**Files:**
- Modify: `apps/backend/prisma/schema.prisma`
- Modify: `apps/backend/src/types.ts`
- Modify: `apps/frontend/src/types.ts`
- Test: `apps/backend/tests/service.test.ts`

- [ ] **Step 1: Add a failing service test** for updating allowed profile fields and filtering a public profile.
- [ ] **Step 2: Run `npm run test:service` and confirm the new test fails because the methods and fields do not exist.**
- [ ] **Step 3: Add nullable/default Prisma User fields and matching TypeScript fields for avatar, signature, public visibility, preferences, distance, and notification settings.**
- [ ] **Step 4: Update PrismaStateStore load/save mappings with defaults for old database rows.**
- [ ] **Step 5: Implement `updateProfile` and `getPublicProfile` in `JubenService`, validating enums, lengths, and private-field filtering.**
- [ ] **Step 6: Run the service tests and Prisma validation.**

### Task 2: Add backend HTTP endpoints and avatar storage

**Files:**
- Create: `apps/backend/src/profile-uploads.ts`
- Modify: `apps/backend/src/app.ts`
- Modify: `apps/backend/src/services.ts`
- Test: `apps/backend/tests/app.test.ts`

- [ ] **Step 1: Add failing HTTP tests for `PATCH /api/profile`, `GET /api/users/:userId/public-profile`, and avatar upload.**
- [ ] **Step 2: Run the targeted app tests and verify they fail with missing routes.**
- [ ] **Step 3: Add Zod request schemas and route handlers.**
- [ ] **Step 4: Add a separate `uploads/avatars` static directory and image validation for MIME type and 5 MB maximum size.**
- [ ] **Step 5: Run app tests and full backend tests.**

### Task 3: Add frontend API and profile editing pages

**Files:**
- Modify: `apps/frontend/src/lib/api.ts`
- Modify: `apps/frontend/src/pages.json`
- Create: `apps/frontend/src/pages/profile/edit.vue`
- Create: `apps/frontend/src/pages/profile/preferences.vue`
- Create: `apps/frontend/src/pages/profile/settings.vue`
- Modify: `apps/frontend/src/pages/profile/index.vue`
- Modify: `apps/frontend/scripts/check-auth-ui.cjs`

- [ ] **Step 1: Add failing UI assertions for edit, preference, notification, privacy, avatar, and public profile entry points.**
- [ ] **Step 2: Run `npm run test:auth-ui` and verify the new assertions fail.**
- [ ] **Step 3: Add API methods, pages, route registrations, and forms with local draft preservation.**
- [ ] **Step 4: Add avatar selection/upload, profile save, preference toggles, and privacy toggle.**
- [ ] **Step 5: Run the UI smoke test and frontend type check.**

### Task 4: Add public profile page and privacy-safe navigation

**Files:**
- Create: `apps/frontend/src/pages/profile/public.vue`
- Modify: `apps/frontend/src/pages/community/detail.vue`
- Modify: `apps/frontend/src/types.ts`
- Modify: `apps/frontend/scripts/check-community-ui.cjs`

- [ ] **Step 1: Add a failing UI assertion for author profile navigation and public profile fields.**
- [ ] **Step 2: Add public profile API types and the page with loading, hidden, and not-found states.**
- [ ] **Step 3: Link community author identity to the public profile page without exposing private data.**
- [ ] **Step 4: Add safe `发私信` and `邀请拼车` entry states that use existing chat/invitation flows only when a valid session context exists.**
- [ ] **Step 5: Run community and profile UI checks.**

### Task 5: Verify database migration and application behaviour

**Files:**
- Verify: `apps/backend/prisma/schema.prisma`
- Verify: `apps/frontend/src/pages/profile/index.vue`

- [ ] **Step 1: Run `npm run prisma:validate` and `npm run db:push`.**
- [ ] **Step 2: Run all backend tests.**
- [ ] **Step 3: Run all frontend smoke tests, type check, and H5 build.**
- [ ] **Step 4: Use the running H5 app to verify profile edit, avatar fallback, public profile, hidden phone/orders, and preference persistence.**
