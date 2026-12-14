const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const messagesPage = read("src/pages/messages/index.vue");
const chatPage = read("src/pages/chat/index.vue");

assert(messagesPage.includes("actionInvitationId"), "message center should guard invitation actions");
assert(messagesPage.includes("pendingInvitationCount"), "message center should show pending invitation count");
assert(messagesPage.includes("formatTime"), "message center should show message timing");
assert(messagesPage.includes("refreshMessages"), "message center should support manual refresh");
assert(messagesPage.includes("loadError"), "message center should expose a retryable error state");
assert(messagesPage.includes("loading"), "message center should show a loading state");
assert(messagesPage.includes("unreadCount"), "message center should show unread chat counts");
assert(messagesPage.includes("clearUnreadChats"), "message center should offer a clear unread action");
assert(messagesPage.includes("intro__unread-action"), "message center should visibly expose the chat read action");
assert(messagesPage.includes("@click=\"clearUnreadChats\""), "chat read action should call the chat-only clear handler");
assert(messagesPage.includes("invitationFeedback"), "message center should retain invitation action feedback");
assert(messagesPage.includes("invitation-feedback"), "message center should render invitation action feedback");
assert(messagesPage.includes("communityActivities"), "message center should list community activity");
assert(messagesPage.includes("activityTypeHint"), "message center should label the kind of community activity");
assert(messagesPage.includes("activity-card__kind"), "community activities should visibly identify their kind");
assert(messagesPage.includes("clearCommunityActivities"), "message center should clear community activity");
assert(messagesPage.includes("goCommunityActivity"), "opening a community response should mark that response read");
assert(messagesPage.includes("markCommunityActivitiesRead"), "message center should persist an individual response read state");
assert(messagesPage.includes("scheduleRealtimeRefresh"), "message center should coalesce rapid realtime events");
assert(messagesPage.includes("realtimeRefreshTimer"), "message center should track a pending realtime refresh");
assert(messagesPage.includes("messageLoadPromise"), "message center should share concurrent loading work");
assert(messagesPage.includes("goCommunityPost"), "community activity should open its post");
assert(messagesPage.includes("friendRequests"), "message center should list friend requests");
assert(messagesPage.includes("acceptFriend"), "message center should accept friend requests");
assert(messagesPage.includes("rejectFriend"), "message center should reject friend requests");
assert(messagesPage.includes("directChats"), "message center should list direct chats");
assert(messagesPage.includes("message-empty-guide"), "message center should guide an empty inbox to sessions");
assert(messagesPage.includes("goHome"), "empty inbox guide should open the home session list");
assert(chatPage.includes("markChatRead"), "opening a chat should mark it read");
assert(read("src/stores/app.ts").includes("setTabBarBadge"), "app store should sync the message tab badge");
assert(chatPage.includes("sending"), "chat should guard repeat sends");
assert(chatPage.includes("message-item--mine"), "chat should visually separate the current user messages");
assert(chatPage.includes("goSession"), "chat should link to the session");
assert(chatPage.includes("loadError"), "chat should expose a retryable error state");
assert(chatPage.includes("formatTime"), "chat should show message timing");

console.log("messages ui smoke check passed");
