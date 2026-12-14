import { createSeedState } from "./seed.js";
import { JubenService } from "./services.js";

const service = new JubenService(createSeedState());
const now = "2026-07-10T10:05:00+08:00";

const leaderLock = service.lockRole({
  sessionId: "session-mirror",
  carGroupId: "session-mirror-car-1",
  userId: "user-aurora",
  roleId: "session-mirror-car-1-role-lan",
  nowIso: now
});
const leaderPayment = service.payOrder({ orderId: leaderLock.order.id, userId: "user-aurora", nowIso: "2026-07-10T10:06:00+08:00" });

const friendRequest = service.createFriendRequest({ requesterUserId: "user-aurora", recipientUserId: "user-caden", reason: "一起约本", source: "profile" });
service.acceptFriendRequest(friendRequest.id, "user-caden");

const invitableSessions = service.listInvitableSessions("user-aurora", "user-caden", "2026-07-10T10:07:00+08:00");
const targetSession = invitableSessions[0];
const targetCar = targetSession.carGroups[0];
const targetRole = targetCar.roles[0];
const invitation = service.inviteFriendToSession({ inviterUserId: "user-aurora", inviteeUserId: "user-caden", carGroupId: targetCar.id, roleId: targetRole.id, nowIso: "2026-07-10T10:08:00+08:00" });
service.acceptInvitation({ invitationId: invitation.id, userId: "user-caden", nowIso: "2026-07-10T10:09:00+08:00" });
const friendLock = service.lockRole({ sessionId: targetSession.id, carGroupId: targetCar.id, userId: "user-caden", roleId: targetRole.id, nowIso: "2026-07-10T11:10:00+08:00" });
const friendPayment = service.payOrder({ orderId: friendLock.order.id, userId: "user-caden", nowIso: "2026-07-10T11:11:00+08:00" });
const finalCar = service.getCarGroupDetail(targetCar.id, "user-aurora");

if (leaderPayment.order.status !== "paid" || friendPayment.order.status !== "paid" || finalCar.leaderUserId !== "user-aurora") {
  throw new Error("模拟业务流未完成");
}

console.log("friend session demo flow passed");
console.log(JSON.stringify({
  leader: { userId: leaderPayment.order.userId, status: leaderPayment.order.status, carGroupId: leaderPayment.order.carGroupId },
  invitation: { id: invitation.id, inviteeUserId: invitation.inviteeUserId, roleId: invitation.roleId },
  friend: { userId: friendPayment.order.userId, status: friendPayment.order.status, roleName: friendPayment.order.roleName },
  carGroup: { id: finalCar.id, leaderUserId: finalCar.leaderUserId, remainingSeats: finalCar.remainingSeats }
}, null, 2));
