import { shallowRef, type App } from "vue";

const storageKey = "jubensha.displayPreferences";

export const themes = [
  { id: "rose", title: "胭脂", color: "#b94e60" },
  { id: "jade", title: "松青", color: "#176652" },
  { id: "indigo", title: "靛蓝", color: "#40528d" }
] as const;
export const fonts = [
  { id: "system", title: "系统字体" },
  { id: "serif", title: "衬线字体" }
] as const;
export const sizes = [
  { id: "standard", title: "标准" },
  { id: "large", title: "较大" },
  { id: "larger", title: "大号" }
] as const;

type DisplayPreferences = {
  theme: typeof themes[number]["id"];
  font: typeof fonts[number]["id"];
  size: typeof sizes[number]["id"];
};
export const defaultDisplay: Readonly<DisplayPreferences> = {
  theme: "rose", font: "system", size: "standard"
};
export const displayPreferences = shallowRef(defaultDisplay);

function validated(value: Partial<DisplayPreferences> | null): DisplayPreferences {
  return {
    theme: themes.find(item => item.id === value?.theme)?.id ?? defaultDisplay.theme,
    font: fonts.find(item => item.id === value?.font)?.id ?? defaultDisplay.font,
    size: sizes.find(item => item.id === value?.size)?.id ?? defaultDisplay.size
  };
}

export function restoreDisplay() {
  try {
    displayPreferences.value = validated(uni.getStorageSync(storageKey));
  } catch {
    displayPreferences.value = defaultDisplay;
  }
}

export function updateDisplay(changes: Partial<DisplayPreferences>) {
  const next = validated({ ...displayPreferences.value, ...changes });
  try {
    uni.setStorageSync(storageKey, next);
    displayPreferences.value = next;
  } catch {
    uni.showToast({ title: "显示设置保存失败，请重试", icon: "none" });
  }
}

export function installDisplay(app: App) {
  // Both H5 and App-Plus render every mounted page from this reactive getter.
  Object.defineProperty(app.config.globalProperties, "$displayClass", {
    get() {
      const { theme, font, size } = displayPreferences.value;
      return `display-theme-${theme} display-font-${font} display-size-${size}`;
    }
  });

  // H5 only permits tab style changes while a tab page is visible.
  let applied = defaultDisplay.theme;
  app.mixin({
    onShow() {
      const { theme } = displayPreferences.value;
      if (theme === applied) return;
      uni.setTabBarStyle({
        selectedColor: themes.find(item => item.id === theme)?.color,
        success() { applied = theme; },
        fail() { /* Retry on the next tab page. */ }
      });
    }
  });
}
