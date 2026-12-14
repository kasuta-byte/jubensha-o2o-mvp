import { randomUUID } from "node:crypto";
import type { RuntimeState, Store, StoreMembershipLevel, UserProfile } from "./types.js";

type StoreActor = { operatorUserId: string; storeId: string };

export class MerchantMemberships {
  constructor(private readonly state: RuntimeState) {}

  private ownedStore(operatorUserId: string, storeId: string) {
    const operator = this.state.users.find(user => user.id === operatorUserId);
    if (!operator?.roles.includes("merchant") || !operator.merchantId) throw new Error("不是商家账号");
    const store = this.state.stores.find(item => item.id === storeId && item.merchantId === operator.merchantId);
    if (!store) throw new Error("不能管理该门店的会员");
    return store;
  }

  private legacyVip(user: UserProfile, store: Store) {
    if (!this.state.merchantVips.some(vip => vip.userId === user.id && vip.merchantId === store.merchantId)) return false;
    const ownedStoreIds = this.state.stores.filter(item => item.merchantId === store.merchantId).map(item => item.id);
    const scopedIds = user.merchantVipStoreIds.filter(id => ownedStoreIds.includes(id));
    return !scopedIds.length || scopedIds.includes(store.id);
  }

  private getLevel(user: UserProfile, store: Store) {
    const assignment = this.state.storeMemberships.find(item => item.storeId === store.id && item.userId === user.id);
    if (assignment) return this.state.storeMembershipLevels.find(item => item.storeId === store.id && item.id === assignment.levelId);
    if (this.legacyVip(user, store)) return { id: null, storeId: store.id, name: "原有 VIP", benefits: "可参加本门店启用 VIP 首轮的场次。", vipEarlyAccess: true };
  }

  canAccessVipWindow(userId: string, storeId: string) {
    const user = this.state.users.find(item => item.id === userId);
    const store = this.state.stores.find(item => item.id === storeId);
    return !!(user && store && this.getLevel(user, store)?.vipEarlyAccess);
  }

  listForPlayer(user: UserProfile) {
    return this.state.stores.flatMap(store => {
      const level = this.getLevel(user, store);
      return level ? [{ storeId: store.id, storeName: store.name, name: level.name, benefits: level.benefits, vipEarlyAccess: level.vipEarlyAccess }] : [];
    });
  }

  getWorkbench(input: StoreActor & { accountId?: string }) {
    const store = this.ownedStore(input.operatorUserId, input.storeId);
    const accountId = input.accountId?.trim();
    const player = accountId ? this.state.users.find(user => user.id === accountId && user.roles.includes("player")) : undefined;
    const playerView = (user: UserProfile) => ({ id: user.id, nickname: user.nickname });
    const legacyIds = this.state.merchantVips.filter(item => item.merchantId === store.merchantId).map(item => item.userId);
    const candidateIds = new Set([...legacyIds, ...this.state.storeMemberships.filter(item => item.storeId === store.id).map(item => item.userId)]);
    const members = this.state.users.filter(user => candidateIds.has(user.id)).flatMap(user => {
      const level = this.getLevel(user, store);
      return level ? [{ ...playerView(user), levelId: level.id, levelName: level.name, vipEarlyAccess: level.vipEarlyAccess }] : [];
    });
    return {
      levels: this.state.storeMembershipLevels.filter(level => level.storeId === store.id),
      members,
      player: player ? playerView(player) : null
    };
  }

  saveLevel(input: StoreActor & { levelId?: string; name: string; benefits: string; vipEarlyAccess: boolean }) {
    this.ownedStore(input.operatorUserId, input.storeId);
    const name = input.name.trim();
    const benefits = input.benefits.trim();
    if (!name || name.length > 30 || benefits.length > 300) throw new Error("请填写 1 至 30 字的名称，权益说明最多 300 字");
    const levels = this.state.storeMembershipLevels.filter(item => item.storeId === input.storeId);
    const existing = levels.find(item => item.id === input.levelId);
    if (input.levelId && !existing) throw new Error("该门店没有此会员等级");
    if (name === "原有 VIP" || levels.some(item => item !== existing && item.name.toLowerCase() === name.toLowerCase())) throw new Error("会员等级名称已存在");
    const level: StoreMembershipLevel = { id: existing?.id ?? randomUUID(), storeId: input.storeId, name, benefits, vipEarlyAccess: input.vipEarlyAccess };
    if (existing) Object.assign(existing, level);
    else this.state.storeMembershipLevels.push(level);
    return level;
  }

  assign(input: StoreActor & { targetUserId: string; levelId: string | null }) {
    const store = this.ownedStore(input.operatorUserId, input.storeId);
    const user = this.state.users.find(item => item.id === input.targetUserId && item.roles.includes("player"));
    if (!user) throw new Error("玩家账号不存在");
    if (input.levelId !== null && !this.state.storeMembershipLevels.some(level => level.id === input.levelId && level.storeId === store.id)) throw new Error("该门店没有此会员等级");
    this.state.storeMemberships = this.state.storeMemberships.filter(item => item.userId !== user.id || item.storeId !== store.id);
    if (input.levelId !== null || this.legacyVip(user, store)) {
      this.state.storeMemberships.push({ storeId: store.id, userId: user.id, levelId: input.levelId });
    }
    return { userId: user.id, levelId: input.levelId };
  }
}
