function backgroundKey(userId: string) {
  return `jubensha.profile.displayBackground.${userId}`;
}

export function displaysProfileBackground(userId: string) {
  try { return uni.getStorageSync(backgroundKey(userId)) !== false; }
  catch { return true; }
}

export function saveProfileBackgroundDisplay(userId: string, displayed: boolean) {
  uni.setStorageSync(backgroundKey(userId), displayed);
}
