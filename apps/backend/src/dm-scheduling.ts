import type { DmAvailabilityOptions, DmBooking, DmMonthlyPlan, DmScriptConfig, DmSlot, RuntimeState, Session } from "./types.js";

const LOCAL_OFFSET = 8 * 60 * 60 * 1000;

export function dmLocalDate(iso: string) {
  return new Date(new Date(iso).getTime() + LOCAL_OFFSET).toISOString().slice(0, 10);
}

function validDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
}

function validSlot(slot: unknown): slot is DmSlot {
  return slot === "noon" || slot === "evening";
}

function nextId(prefix: string, entries: Array<{ id: string }>) {
  let number = entries.length + 1;
  while (entries.some((entry) => entry.id === `${prefix}-${number}`)) number++;
  return `${prefix}-${number}`;
}

export class DmScheduling {
  constructor(private readonly state: RuntimeState) {}

  merchantId(userId: string) {
    const user = this.state.users.find((entry) => entry.id === userId);
    if (!user?.roles.includes("merchant") || !user.merchantId) throw new Error("不是商家账号");
    if (!this.state.merchants.some((entry) => entry.id === user.merchantId)) throw new Error("商家不存在");
    return user.merchantId;
  }

  private store(storeId: string, merchantId: string) {
    const store = this.state.stores.find((entry) => entry.id === storeId);
    if (!store) throw new Error("门店不存在");
    if (store.merchantId !== merchantId) throw new Error("不能管理其他商家的门店");
    return store;
  }

  private dm(dmId: string, merchantId: string) {
    const dm = this.state.dms.find((entry) => entry.id === dmId);
    if (!dm) throw new Error("DM不存在");
    if (!this.state.stores.some((entry) => entry.id === dm.residentStoreId && entry.merchantId === merchantId)) throw new Error("DM不属于该商家");
    return dm;
  }

  private config(merchantId: string, scriptId: string) {
    const config = this.state.dmScriptConfigs.find((entry) => entry.merchantId === merchantId && entry.scriptId === scriptId);
    if (!config) throw new Error("请先配置剧本的DM演绎角色和可演绎DM");
    return config;
  }

  isActive(booking: DmBooking, now = new Date()) {
    if (booking.status === "released") return false;
    const car = this.state.carGroups.find((entry) => entry.id === booking.carGroupId);
    const session = this.state.sessions.find((entry) => entry.id === car?.sessionId);
    if (!car || !session || car.status === "cancelled" || session.status === "cancelled") return false;
    if (booking.status === "confirmed") return true;
    const order = this.state.orders.find((entry) => entry.id === booking.orderId);
    return !!booking.expiresAt && new Date(booking.expiresAt).getTime() > now.getTime() && order?.status === "pending_payment";
  }

  private commitments(dmId: string, now = new Date()) {
    const bookings = this.state.dmBookings.filter((entry) => entry.dmId === dmId && this.isActive(entry, now)).map((entry) => {
      const car = this.state.carGroups.find((car) => car.id === entry.carGroupId)!;
      const session = this.state.sessions.find((session) => session.id === car.sessionId)!;
      return { id: entry.id, startsAt: entry.startsAt, endsAt: entry.endsAt, slot: session.slot ?? this.inferSlot(entry.startsAt), session };
    });
    const legacy = this.state.sessions.filter((entry) => entry.dmSelectionMode !== "leader" && entry.dmId === dmId && entry.status !== "cancelled").map((session) => ({
      id: session.id,
      startsAt: session.startsAt,
      endsAt: session.endsAt ?? new Date(new Date(session.startsAt).getTime() + (session.durationMinutes ?? 720) * 60_000).toISOString(),
      slot: session.slot ?? this.inferSlot(session.startsAt),
      session
    }));
    return [...bookings, ...legacy];
  }

  private inferSlot(iso: string): DmSlot {
    return new Date(new Date(iso).getTime() + LOCAL_OFFSET).getUTCHours() < 18 ? "noon" : "evening";
  }

  assertIntervalAvailable(input: { dmId: string; startsAt: string; endsAt: string; excludeBookingId?: string; excludeSessionId?: string }) {
    const conflict = this.commitments(input.dmId).find((entry) => entry.id !== input.excludeBookingId && entry.id !== input.excludeSessionId
      && new Date(entry.startsAt).getTime() < new Date(input.endsAt).getTime()
      && new Date(input.startsAt).getTime() < new Date(entry.endsAt).getTime());
    if (conflict) throw new Error(`与已有场次「${conflict.session.title}」时间冲突`);
  }

  getSettings(userId: string) {
    const merchantId = this.merchantId(userId);
    const stores = this.state.stores.filter((entry) => entry.merchantId === merchantId);
    const storeIds = new Set(stores.map((entry) => entry.id));
    const dms = this.state.dms.filter((entry) => storeIds.has(entry.residentStoreId));
    const dmIds = new Set(dms.map((entry) => entry.id));
    const now = new Date();
    const commitments = dms.flatMap((dm) => this.commitments(dm.id, now).map((entry) => ({ ...entry, dmId: dm.id })));
    const monthlyUsage = new Map<string, { dmId: string; month: string; count: number }>();
    for (const commitment of commitments) {
      const month = dmLocalDate(commitment.startsAt).slice(0, 7);
      const key = `${commitment.dmId}:${month}`;
      const usage = monthlyUsage.get(key) ?? { dmId: commitment.dmId, month, count: 0 };
      usage.count++;
      monthlyUsage.set(key, usage);
    }
    return structuredClone({
      stores,
      scripts: this.state.scripts,
      dms,
      configs: this.state.dmScriptConfigs.filter((entry) => entry.merchantId === merchantId),
      plans: this.state.dmMonthlyPlans.filter((entry) => dmIds.has(entry.dmId)),
      legacyAssignments: commitments.filter((entry) => entry.session.dmSelectionMode !== "leader").map((entry) => ({
        id: entry.session.id,
        dmId: entry.dmId,
        sessionTitle: entry.session.title,
        startsAt: entry.startsAt,
        endsAt: entry.endsAt,
        date: dmLocalDate(entry.startsAt),
        slot: entry.slot,
        status: "fixed" as const
      })),
      monthlyUsage: [...monthlyUsage.values()],
      bookings: this.state.dmBookings.filter((entry) => dmIds.has(entry.dmId)).map((booking) => {
        const car = this.state.carGroups.find((entry) => entry.id === booking.carGroupId);
        const session = this.state.sessions.find((entry) => entry.id === car?.sessionId);
        return { ...booking, dmName: dms.find((entry) => entry.id === booking.dmId)?.name ?? "DM", sessionTitle: session?.title ?? "", date: dmLocalDate(booking.startsAt), slot: session?.slot ?? this.inferSlot(booking.startsAt) };
      })
    });
  }

  getCalendar(userId: string, month: string, view: "merchant" | "dm") {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !validDate(`${month}-01`)) throw new Error("月份格式应为 YYYY-MM");
    const start = Date.parse(`${month}-01T00:00:00+08:00`);
    const next = new Date(`${month}-01T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const end = next.getTime() - LOCAL_OFFSET;
    let merchantId: string | undefined;
    let dms;
    if (view === "merchant") {
      merchantId = this.merchantId(userId);
      const ids = new Set(this.state.stores.filter(item => item.merchantId === merchantId).map(item => item.id));
      dms = this.state.dms.filter(item => ids.has(item.residentStoreId));
    } else if (view === "dm") {
      const user = this.state.users.find(item => item.id === userId);
      if (!user?.roles.includes("dm") || !user.dmId) throw new Error("不是DM账号");
      const dm = this.state.dms.find(item => item.id === user.dmId);
      if (!dm) throw new Error("DM档案不存在");
      dms = [dm];
    } else { throw new Error("无效的日历视角"); }
    const dmIds = new Set(dms.map(item => item.id));
    const now = new Date();
    const all = dms.flatMap(dm => this.commitments(dm.id, now).map(item => ({ ...item, dmId: dm.id })))
      .filter(item => !merchantId || item.session.merchantId === merchantId);
    const bookingById = new Map(this.state.dmBookings.map(item => [item.id, item]));
    const carById = new Map(this.state.carGroups.map(item => [item.id, item]));
    const commitments = all.filter(item => Date.parse(item.startsAt) < end && Date.parse(item.endsAt) > start)
      .map(item => {
        const booking = item.session.dmSelectionMode === "leader" ? bookingById.get(item.id) : undefined;
        const car = booking ? carById.get(booking.carGroupId) : undefined;
        return {
          id: item.id, dmId: item.dmId, sessionId: item.session.id, sessionTitle: item.session.title,
          storeId: item.session.storeId, startsAt: item.startsAt, endsAt: item.endsAt,
          date: dmLocalDate(item.startsAt), slot: item.slot,
          status: booking ? booking.status as "held" | "confirmed" : "fixed" as const,
          ...(booking ? { carGroupId: booking.carGroupId, carLabel: car ? `${car.carNumber}号车` : "车次", roleName: booking.roleName,
            ...(booking.status === "held" ? { expiresAt: booking.expiresAt } : {}) } : {})
        };
      }).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
    const storeIds = new Set([...dms.map(item => item.residentStoreId), ...commitments.map(item => item.storeId)]);
    return structuredClone({
      month, view,
      stores: this.state.stores.filter(item => merchantId ? item.merchantId === merchantId : storeIds.has(item.id)).map(({ id, name }) => ({ id, name })),
      dms: dms.map(item => ({ id: item.id, name: item.alias || item.name, storeId: item.residentStoreId })),
      plans: this.state.dmMonthlyPlans.filter(item => dmIds.has(item.dmId) && item.month === month),
      monthlyUsage: dms.map(dm => ({ dmId: dm.id, month, count: all.filter(item => item.dmId === dm.id && dmLocalDate(item.startsAt).slice(0, 7) === month).length })),
      commitments
    });
  }

  saveStoreSettings(input: { operatorUserId: string; storeId: string; noonStartsAt: string; eveningStartsAt: string }) {
    const store = this.store(input.storeId, this.merchantId(input.operatorUserId));
    if (![input.noonStartsAt, input.eveningStartsAt].every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error("时段开始时间应为HH:mm");
    if (input.noonStartsAt >= input.eveningStartsAt) throw new Error("午间开始时间必须早于晚间开始时间");
    store.noonStartsAt = input.noonStartsAt;
    store.eveningStartsAt = input.eveningStartsAt;
    return structuredClone(store);
  }

  saveScriptConfig(input: { operatorUserId: string; storeId?: string; scriptId: string; durationMinutes: number; roles: DmScriptConfig["roles"]; capabilities: DmScriptConfig["capabilities"] }) {
    const merchantId = this.merchantId(input.operatorUserId);
    const store = input.storeId ? this.store(input.storeId, merchantId) : undefined;
    if (!this.state.scripts.some((entry) => entry.id === input.scriptId)) throw new Error("剧本不存在");
    if (!Number.isInteger(input.durationMinutes) || input.durationMinutes < 600 || input.durationMinutes > 720) throw new Error("剧本时长必须为600至720分钟");
    const existing = this.state.dmScriptConfigs.find((entry) => entry.merchantId === merchantId && entry.scriptId === input.scriptId);
    const roles = input.roles.map((role) => ({ id: role.id.trim(), name: role.name.trim(), summary: role.summary.trim() }));
    if (!roles.length || roles.some((role) => !role.id || !role.name) || new Set(roles.map((role) => role.id)).size !== roles.length) throw new Error("DM演绎角色需要唯一ID和名称");
    if (new Set(roles.map((role) => role.name)).size !== roles.length) throw new Error("DM演绎角色名称不能重复");
    const roleIds = new Set(roles.map((role) => role.id));
    if (this.state.dmScriptConfigs.some((config) => config !== existing && config.roles.some((role) => roleIds.has(role.id)))) throw new Error("演绎角色ID已属于其他剧本配置");
    const capabilities = input.capabilities.map((capability) => ({ dmId: capability.dmId, roleIds: [...capability.roleIds] }));
    if (new Set(capabilities.map((entry) => entry.dmId)).size !== capabilities.length) throw new Error("DM配置不能重复");
    for (const capability of capabilities) {
      const dm = this.dm(capability.dmId, merchantId);
      if (store && dm.residentStoreId !== store.id) throw new Error("只能编辑当前门店的 DM 能力");
      if (!capability.roleIds.length || new Set(capability.roleIds).size !== capability.roleIds.length || capability.roleIds.some((id) => !roleIds.has(id))) throw new Error("DM可演绎角色必须属于本剧本的NPC列表");
    }
    if (store && existing) {
      const otherStoreCapabilities = existing.capabilities.filter(capability =>
        this.state.dms.find(dm => dm.id === capability.dmId)?.residentStoreId !== store.id);
      if (otherStoreCapabilities.some(capability => capability.roleIds.some(id => !roleIds.has(id)))) {
        throw new Error("其他门店仍有 DM 可演此角色，请先移除对应能力");
      }
      capabilities.push(...otherStoreCapabilities);
    }
    for (const booking of this.state.dmBookings.filter((entry) => this.isActive(entry))) {
      const car = this.state.carGroups.find((entry) => entry.id === booking.carGroupId)!;
      const session = this.state.sessions.find((entry) => entry.id === car.sessionId)!;
      if (session.scriptId !== input.scriptId || session.merchantId !== merchantId) continue;
      if (!capabilities.some((entry) => entry.dmId === booking.dmId && entry.roleIds.includes(booking.dmRoleId))) throw new Error("已有有效预约使用此DM演绎角色，不能删除其能力配置");
    }
    const config: DmScriptConfig = { id: existing?.id ?? nextId("dm-config", this.state.dmScriptConfigs), merchantId, scriptId: input.scriptId, durationMinutes: input.durationMinutes, roles, capabilities };
    if (existing) Object.assign(existing, config);
    else this.state.dmScriptConfigs.push(config);
    return structuredClone(config);
  }

  saveMonthlyPlan(input: { operatorUserId: string; dmId: string; month: string; maxBookings: number; days: DmMonthlyPlan["days"] }) {
    this.dm(input.dmId, this.merchantId(input.operatorUserId));
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) throw new Error("月份格式应为YYYY-MM");
    if (!Number.isInteger(input.maxBookings) || input.maxBookings < 0) throw new Error("月预约上限必须为非负整数");
    const days = input.days.map((day) => ({ date: day.date, slots: [...day.slots] }));
    if (new Set(days.map((entry) => entry.date)).size !== days.length) throw new Error("排班日期不能重复");
    for (const day of days) {
      if (!validDate(day.date) || !day.date.startsWith(`${input.month}-`)) throw new Error("排班日期必须是本月有效日期");
      if (day.slots.some((slot) => !validSlot(slot)) || new Set(day.slots).size !== day.slots.length) throw new Error("排班时段只能选择午间或晚间且不能重复");
    }
    const commitments = this.commitments(input.dmId).filter((entry) => dmLocalDate(entry.startsAt).startsWith(`${input.month}-`));
    if (input.maxBookings < commitments.length) throw new Error(`月预约上限不能低于已有有效预约数（${commitments.length}）`);
    for (const commitment of commitments) {
      if (!days.some((day) => day.date === dmLocalDate(commitment.startsAt) && day.slots.includes(commitment.slot))) throw new Error("已有有效预约的日期和时段不能移除");
    }
    const existing = this.state.dmMonthlyPlans.find((entry) => entry.dmId === input.dmId && entry.month === input.month);
    const plan: DmMonthlyPlan = { id: existing?.id ?? nextId("dm-plan", this.state.dmMonthlyPlans), dmId: input.dmId, month: input.month, maxBookings: input.maxBookings, days };
    if (existing) Object.assign(existing, plan);
    else this.state.dmMonthlyPlans.push(plan);
    return structuredClone(plan);
  }

  merchantOptions(input: { operatorUserId: string; scriptId: string; storeId: string; date: string; slot: DmSlot }) {
    const merchantId = this.merchantId(input.operatorUserId);
    const store = this.store(input.storeId, merchantId);
    const config = this.config(merchantId, input.scriptId);
    if (!validDate(input.date) || !validSlot(input.slot)) throw new Error("请选择有效场次日期和午间/晚间时段");
    const startTime = input.slot === "noon" ? store.noonStartsAt ?? "12:00" : store.eveningStartsAt ?? "18:00";
    const startsAt = new Date(`${input.date}T${startTime}:00+08:00`).toISOString();
    const endsAt = new Date(new Date(startsAt).getTime() + config.durationMinutes * 60_000).toISOString();
    return this.options({ merchantId, scriptId: input.scriptId, storeId: input.storeId, startsAt, endsAt, slot: input.slot, durationMinutes: config.durationMinutes });
  }

  carOptions(carGroupId: string, userId: string) {
    if (!this.state.users.some((entry) => entry.id === userId)) throw new Error("用户不存在");
    const car = this.state.carGroups.find((entry) => entry.id === carGroupId);
    if (!car) throw new Error("车次不存在");
    const session = this.state.sessions.find((entry) => entry.id === car.sessionId)!;
    return this.sessionOptions(session, car.id);
  }

  sessionOptions(session: Omit<Session, "status">, excludeCarGroupId?: string) {
    if (session.dmSelectionMode !== "leader" || !session.slot || !session.endsAt || !session.durationMinutes) throw new Error("该场次使用固定DM");
    return this.options({ merchantId: session.merchantId, scriptId: session.scriptId, storeId: session.storeId, startsAt: session.startsAt, endsAt: session.endsAt, slot: session.slot, durationMinutes: session.durationMinutes, candidateIds: session.dmCandidateIds, excludeCarGroupId });
  }

  private options(input: { merchantId: string; scriptId: string; storeId: string; startsAt: string; endsAt: string; slot: DmSlot; durationMinutes: number; candidateIds?: string[]; excludeCarGroupId?: string }): DmAvailabilityOptions {
    const config = this.config(input.merchantId, input.scriptId);
    const now = new Date();
    const date = dmLocalDate(input.startsAt);
    const month = date.slice(0, 7);
    const candidates = this.state.dms.filter((dm) => dm.residentStoreId === input.storeId && config.capabilities.some((entry) => entry.dmId === dm.id) && (!input.candidateIds || input.candidateIds.includes(dm.id))).map((dm) => {
      const capability = config.capabilities.find((entry) => entry.dmId === dm.id)!;
      const roles = config.roles.filter((entry) => capability.roleIds.includes(entry.id));
      const plan = this.state.dmMonthlyPlans.find((entry) => entry.dmId === dm.id && entry.month === month);
      const excludedIds = this.state.dmBookings.filter((entry) => entry.carGroupId === input.excludeCarGroupId).map((entry) => entry.id);
      const allCommitments = this.commitments(dm.id, now);
      const commitments = allCommitments.filter((entry) => !excludedIds.includes(entry.id));
      const monthlyUsed = allCommitments.filter((entry) => dmLocalDate(entry.startsAt).slice(0, 7) === month).length;
      const otherMonthlyUsed = commitments.filter((entry) => dmLocalDate(entry.startsAt).slice(0, 7) === month).length;
      let reason: string | undefined;
      if (!roles.length) reason = "DM没有可演绎的NPC角色";
      else if (!plan || !plan.days.some((day) => day.date === date && day.slots.includes(input.slot))) reason = "该日期和时段未排班";
      else if (otherMonthlyUsed >= plan.maxBookings) reason = `本月预约已达上限（${monthlyUsed}/${plan.maxBookings}）`;
      else {
        const conflict = commitments.find((entry) => new Date(entry.startsAt).getTime() < new Date(input.endsAt).getTime() && new Date(input.startsAt).getTime() < new Date(entry.endsAt).getTime());
        if (conflict) reason = `与已有场次「${conflict.session.title}」时间冲突`;
      }
      return { dmId: dm.id, name: dm.name, avatar: dm.avatar, roles: structuredClone(roles), available: !reason, ...(reason ? { reason } : {}), monthlyUsed, maxBookings: plan?.maxBookings ?? 0 };
    });
    return { startsAt: input.startsAt, endsAt: input.endsAt, durationMinutes: input.durationMinutes, candidates };
  }

  hold(input: { carGroupId: string; userId: string; orderId: string; dmId: string; dmRoleId: string; expiresAt: string }) {
    const options = this.carOptions(input.carGroupId, input.userId);
    const candidate = options.candidates.find((entry) => entry.dmId === input.dmId);
    if (!candidate) throw new Error("所选DM不在本车次候选池中");
    if (!candidate.available) throw new Error(candidate.reason ?? "DM不可预约");
    const role = candidate.roles.find((entry) => entry.id === input.dmRoleId);
    if (!role) throw new Error("所选DM不能演绎该NPC角色");
    const booking: DmBooking = { id: nextId("dm-booking", this.state.dmBookings), dmId: input.dmId, carGroupId: input.carGroupId, orderId: input.orderId, dmRoleId: role.id, roleName: role.name, roleSummary: role.summary,
      startsAt: options.startsAt, endsAt: options.endsAt, status: "held", expiresAt: input.expiresAt };
    this.state.dmBookings.push(booking);
    return booking;
  }

  activeCarBooking(carGroupId: string, now = new Date()) {
    return this.state.dmBookings.find((entry) => entry.carGroupId === carGroupId && this.isActive(entry, now));
  }

  releaseOrder(orderId: string) {
    for (const booking of this.state.dmBookings.filter((entry) => entry.orderId === orderId && entry.status !== "released")) {
      booking.status = "released";
      delete booking.expiresAt;
    }
  }

  releaseCar(carGroupId: string) {
    for (const booking of this.state.dmBookings.filter((entry) => entry.carGroupId === carGroupId && entry.status !== "released")) this.releaseOrder(booking.orderId);
  }
}
