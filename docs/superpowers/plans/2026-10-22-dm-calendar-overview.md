# DM Calendar Overview Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development to implement this plan task-by-task. The user has approved implementation in this session.

**Goal:** Give merchants an aggregate month calendar and DMs a private self calendar.

**Architecture:** A scoped read API projects existing plans and commitments; a shared frontend page and pure daily projection render both audiences. Existing editing remains in dm-settings and accepts selected DM/date navigation parameters. No database migration.

**Tech Stack:** Fastify, TypeScript, uni-app/Vue 3, node:test.

## Interface contract

GET `/api/workbench/dm-calendar?userId=...&month=YYYY-MM&view=merchant|dm`.
Return `DmCalendarData`: `month`, `view`, `stores: {id,name}[]`, `dms: {id,name,storeId}[]`, `plans: DmMonthlyPlan[]`, `monthlyUsage: {dmId,month,count}[]`, `commitments: DmCalendarEntry[]`.
Entry: `id,dmId,sessionId,sessionTitle,storeId,startsAt,endsAt,date,slot,status` (fixed|held|confirmed); optional `carGroupId,carLabel,roleName,expiresAt`. Only active commitments intersecting the month. Usage counts starts in month, not overlapping days.

## Tasks

- [x] Backend tests first in `apps/backend/tests/dm-api.test.ts`: GET returns 200 for merchant, restricts DM to own account, rejects player and bad month; checks adjacent month commitments and cancelled/expired entries.
- [x] Run `apps/backend/node_modules/.bin/tsx.cmd --test apps/backend/tests/dm-api.test.ts`; observe 404 before implementing.
- [x] Add `getCalendar` in `apps/backend/src/dm-scheduling.ts` using existing merchant ownership and commitments/isActive helpers. Validate month; calculate `[monthStart,nextMonthStart)` in UTC+8; filter with `startsAt < end && endsAt > start`. Whitelist fields, scope DM from user's dmId. Add service wrapper and route in services.ts/app.ts.
- [x] Re-run API tests, then backend test suite and build.
- [x] Add frontend contract in types.ts and api.ts. In `pages/schedule/calendar-model.ts`, project each day's union of planned DMs and interval-overlapping commitments, once per DM. Test multiple DMs, same DM multiple entries, midnight boundary, crossmonth and released/expired exclusion at the API layer.
- [x] Run frontend model tests using backend tsx; verify missing implementation fails, then implement and re-run.
- [x] Add `pages/schedule/index.vue` shared calendar: month navigation, today, store/DM filters for merchant, two name chips plus count, selected-day full details, self monthly usage, error/retry/empty states. Fetch on show/month changes with request version and account guards, clear on hide, refresh held expiry. Use UTC+8 formatting. Add route and merchant/DM home/profile entrances.
- [x] Update dm-settings to accept tab=calendar, dmId, date, preserve selected date on load, and link to calendar. Changes only to entry/draft selection; preserve capability editing.
- [x] Verify frontend type-check and H5 build. Browser-check 375×812 and wider layout for merchant and DM with isolated memory data; verify month/filter/day selection, self restriction, edit handoff, no horizontal overflow. Do not overwrite real data.
- [x] Review focused diff for permissions, midnight boundary, stale requests, and existing draft behavior. Update design status and record verified outcomes. Keep changes in existing working branch; avoid committing unrelated uncommitted work.
