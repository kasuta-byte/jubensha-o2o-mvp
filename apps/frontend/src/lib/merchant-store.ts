function merchantStoreStorageKey(userId: string) {
  return `merchant-store:${userId}`;
}

export function resolveMerchantStoreId(userId: string, stores: ReadonlyArray<{ id: string }>, requestedId?: string) {
  const saved: unknown = userId ? uni.getStorageSync(merchantStoreStorageKey(userId)) : "";
  const previous = typeof saved === "string" ? saved : "";
  return [requestedId, previous].find(id => stores.some(store => store.id === id)) || stores[0]?.id || "";
}

export function setCurrentMerchantStoreId(userId: string, storeId: string) {
  if (userId && storeId) uni.setStorageSync(merchantStoreStorageKey(userId), storeId);
}
