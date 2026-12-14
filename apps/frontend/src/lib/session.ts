export const USER_ID_KEY = 'jubensha.currentUserId';
export const TOKEN_KEY = 'jubensha.token';
const listeners = new Set<() => void>();
let revision = 0;

export function sessionSnapshot() {
  return { token: String(uni.getStorageSync(TOKEN_KEY) || ''), userId: String(uni.getStorageSync(USER_ID_KEY) || ''), revision };
}
export function isCurrentSession(snapshot: ReturnType<typeof sessionSnapshot>) {
  const current = sessionSnapshot();
  return snapshot.token === current.token && snapshot.userId === current.userId && snapshot.revision === current.revision;
}
export function onSessionChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function saveSession(token: string, userId: string) {
  uni.setStorageSync(TOKEN_KEY, token);
  uni.setStorageSync(USER_ID_KEY, userId);
  revision++;
  listeners.forEach(listener => listener());
}
export function clearSession(snapshot = sessionSnapshot(), navigate = false) {
  if (!isCurrentSession(snapshot)) return;
  uni.removeStorageSync(TOKEN_KEY);
  uni.removeStorageSync(USER_ID_KEY);
  revision++;
  listeners.forEach(listener => listener());
  if (navigate) uni.reLaunch({ url: '/pages/login/index' });
}
