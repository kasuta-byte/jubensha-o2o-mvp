export interface MapPoint {
  latitude: number
  longitude: number
}

export interface CurrentLocation extends MapPoint {
  city?: string
  address?: string
}

export function validatePoint(value: unknown): value is MapPoint {
  if (!value || typeof value !== 'object') return false
  const point = value as Partial<MapPoint>
  return typeof point.latitude === 'number' && Number.isFinite(point.latitude)
    && typeof point.longitude === 'number' && Number.isFinite(point.longitude)
    && point.latitude >= -90 && point.latitude <= 90
    && point.longitude >= -180 && point.longitude <= 180
}

function locationError(error: unknown): Error {
  const message = String((error as { errMsg?: string })?.errMsg || error || '')
  if (/auth|denied|permission|deny|权限/i.test(message)) {
    return new Error('定位权限未开启，请在系统设置中允许定位，或手动填写位置')
  }
  if (/cancel/i.test(message)) return new Error('已取消定位，可重试或手动填写位置')
  return new Error('定位失败，请检查系统定位服务及网络后重试，或手动填写位置')
}

// #ifdef APP-PLUS
function requireAndroid(): void {
  if (uni.getSystemInfoSync().platform !== 'android') throw new Error('当前定位和地图选点仅支持安卓 App，请手动填写位置')
}
// #endif

export function locateCurrent(): Promise<CurrentLocation> {
  // #ifdef APP-PLUS
  return new Promise((resolve, reject) => {
    requireAndroid()
    if (typeof uni.getLocation !== 'function') {
      reject(new Error('当前安装包不支持定位，请安装包含定位模块的新版本'))
      return
    }
    uni.getLocation({
      type: 'gcj02',
      geocode: true,
      timeout: 15000,
      success(result) {
        if (!validatePoint(result)) { reject(new Error('定位返回的坐标无效，请重试')); return }
        const address = result.address
        const rawCity = address?.city || (/^(北京市|上海市|天津市|重庆市)$/.test(address?.province || '') ? address?.province : '')
        resolve({
          latitude: result.latitude,
          longitude: result.longitude,
          city: rawCity?.trim().replace(/市$/, '') || undefined,
          address: address ? [address.province, address.city, address.district, address.street, address.streetNum].filter(Boolean).join('') || undefined : undefined,
        })
      },
      fail(error) { reject(locationError(error)) },
    })
  })
  // #endif
  return Promise.reject(new Error('当前定位仅支持安卓 App，请手动填写城市或位置'))
}

export function openStoreMap(store: { name: string; address: string; latitude?: number | null; longitude?: number | null }): Promise<void> {
  if (!validatePoint(store)) return Promise.reject(new Error('商家尚未设置有效位置坐标'))
  // #ifdef APP-PLUS
  return new Promise((resolve, reject) => {
    if (typeof uni.openLocation !== 'function') { reject(new Error('当前安装包不支持地图，请安装包含地图模块的新版本')); return }
    uni.openLocation({
      latitude: store.latitude,
      longitude: store.longitude,
      name: store.name,
      address: store.address,
      success() { resolve() },
      fail() { reject(new Error('无法打开门店地图，请检查地图模块后重试')) },
    })
  })
  // #endif
  // #ifdef H5
  return new Promise((resolve, reject) => {
    if (!globalThis.location || typeof globalThis.location.assign !== 'function') { reject(new Error('当前环境无法打开高德地图链接')); return }
    const url = `https://uri.amap.com/marker?position=${store.longitude},${store.latitude}&name=${encodeURIComponent(store.name)}&coordinate=gaode&callnative=1&src=jubensha`
    globalThis.location.assign(url)
    resolve()
  })
  // #endif
  return Promise.reject(new Error('当前平台暂不支持查看门店地图'))
}

function openAmapUrl(url: string): void {
  // #ifdef APP-PLUS
  const runtime = (globalThis as typeof globalThis & { plus?: { runtime?: { openURL: (url: string, onError: () => void) => void } } }).plus?.runtime
  if (!runtime) throw new Error('当前安装包无法打开高德地图链接')
  runtime.openURL(url, () => uni.showToast({ title: '无法打开高德地图，请重试', icon: 'none' }))
  return
  // #endif
  // #ifdef H5
  if (!globalThis.location || typeof globalThis.location.assign !== 'function') throw new Error('当前环境无法打开高德地图链接')
  globalThis.location.assign(url)
  return
  // #endif
  throw new Error('当前平台暂不支持打开高德地图链接')
}

export async function searchStoreAddress(store: { name: string; address: string; city?: string }): Promise<void> {
  const keyword = store.address.trim() || store.name.trim()
  if (!keyword) throw new Error('门店暂未填写可查询的地址')
  const city = store.city?.trim()
  openAmapUrl(`https://uri.amap.com/search?keyword=${encodeURIComponent(keyword)}${city ? `&city=${encodeURIComponent(city)}` : ''}&view=map&callnative=1&src=jubensha`)
}

export async function openStoreRoute(store: { name: string; latitude?: number | null; longitude?: number | null }): Promise<void> {
  if (!validatePoint(store)) throw new Error('商家尚未设置有效位置坐标')
  const destination = `${store.longitude},${store.latitude},${store.name}`
  openAmapUrl(`https://uri.amap.com/navigation?to=${encodeURIComponent(destination)}&callnative=1&src=jubensha`)
}

export function pickStoreLocation(initial?: MapPoint): Promise<MapPoint> {
  // #ifdef APP-PLUS
  return new Promise((resolve, reject) => {
    requireAndroid()
    if (typeof uni.navigateTo !== 'function') { reject(new Error('当前环境不支持原生地图选点')); return }
    let channel: UniApp.EventChannel | undefined
    let settled = false
    const cleanup = () => {
      channel?.off('amap:confirm', confirm)
      channel?.off('amap:cancel', cancel)
      channel = undefined
    }
    const confirm = (point: unknown) => {
      if (settled) return
      settled = true
      cleanup()
      if (validatePoint(point)) resolve({ latitude: point.latitude, longitude: point.longitude })
      else reject(new Error('选点返回的坐标无效，请重新选择'))
    }
    const cancel = () => {
      if (settled) return
      settled = true
      cleanup()
      reject(new Error('已取消地图选点'))
    }
    const query = validatePoint(initial) ? `?latitude=${initial.latitude}&longitude=${initial.longitude}` : ''
    uni.navigateTo({
      url: `/pages/location/picker${query}`,
      // Register before page startup: a fast back/unload may precede success.
      events: { 'amap:confirm': confirm, 'amap:cancel': cancel },
      success(result) {
        channel = result.eventChannel
        if (!channel) { reject(new Error('当前安装包不支持地图选点通信，请更新版本')); return }
        if (settled) cleanup()
      },
      fail() {
        settled = true
        cleanup()
        reject(new Error('无法打开地图选点页，请更新包含地图模块的安装包'))
      },
    })
  })
  // #endif
  return Promise.reject(new Error('地图选点仅支持安卓 App，请在安卓端设置门店位置'))
}
