<script setup lang="ts">
import { onLaunch, onShow } from "@dcloudio/uni-app";
import { startNetworkRecovery, recoverConnection } from "./lib/connection-recovery";
// #ifndef APP-PLUS-NVUE
import { restoreDisplay } from "./lib/display-preferences";
import { connectUserEvents } from "./lib/user-events";
// #endif

onLaunch(() => {
  // #ifndef APP-PLUS-NVUE
  restoreDisplay();
  void connectUserEvents();
  // #endif
  startNetworkRecovery();
  console.log("Jubensha app launch");
});
onShow(() => { void recoverConnection(); });
</script>

<style>
/* #ifndef APP-PLUS-NVUE */
:root,
page {
  --midnight-bg: #f7f6f3;
  --midnight-panel: #ffffff;
  --midnight-panel-soft: #f8ebee;
  --midnight-ink: #29272c;
  --midnight-muted: #68646d;
  --midnight-coral: #b94e60;
  --midnight-line: #e7e3e4;
  --success: #2f7564;
  --success-soft: #e8f4ef;
  --warning: #93651e;
  --warning-soft: #fff5e0;
  --danger: #bb3d43;
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
}

.page-shell.display-theme-jade {
  --midnight-bg: #f0f6f3;
  --midnight-panel-soft: #e5f4ee;
  --midnight-ink: #1e312e;
  --midnight-muted: #456359;
  --midnight-coral: #176652;
  --midnight-line: #ccdfd7;
}

.page-shell.display-theme-indigo {
  --midnight-bg: #f2f5fc;
  --midnight-panel-soft: #e9effe;
  --midnight-ink: #1e293d;
  --midnight-muted: #4e5f77;
  --midnight-coral: #40528d;
  --midnight-line: #d5deef;
}

/* Resolve aliases again where the palette changes, not only on the document. */
:root,
page,
.page-shell {
  --midnight-rose: var(--midnight-coral);
  --midnight-violet: var(--warning);
  --surface: var(--midnight-panel);
  --surface-soft: var(--midnight-panel-soft);
  --text-primary: var(--midnight-ink);
  --text-secondary: var(--midnight-muted);
  --primary: var(--midnight-coral);
  --primary-soft: var(--midnight-panel-soft);
  --bg-ink: var(--midnight-bg);
  --bg-soft: var(--midnight-bg);
  --card: var(--midnight-panel);
  --line: var(--midnight-line);
  --text-main: var(--midnight-ink);
  --text-soft: var(--midnight-muted);
  --accent: var(--midnight-coral);
  --accent-deep: var(--midnight-rose);
  --gold: var(--warning);
  --mint: var(--success);
  background: var(--midnight-bg);
  color: var(--midnight-ink);
}

.page-shell.display-font-serif {
  /* Override page-local font-family: inherit rules regardless of CSS chunk order. */
  font-family: "Songti SC", "Noto Serif CJK SC", "Noto Serif SC", SimSun, serif !important;
}

.display-font-serif button,
.display-font-serif input,
.display-font-serif textarea {
  font-family: inherit;
}

.display-size-large { --display-scale: 1.12; font-size: 112%; }
.display-size-larger { --display-scale: 1.25; font-size: 125%; }
.display-size-large,
.display-size-larger {
  overflow-wrap: anywhere;
}
.display-size-large .primary-btn,
.display-size-large .ghost-btn,
.display-size-larger .primary-btn,
.display-size-larger .ghost-btn {
  white-space: normal;
  line-height: 1.5;
}

view,
text,
button,
input,
textarea,
uni-scroll-view {
  box-sizing: border-box;
}

.page-shell {
  min-height: 100vh;
  width: 100%;
  max-width: 980px;
  margin: 0 auto;
  padding: 28rpx 24rpx calc(48rpx + env(safe-area-inset-bottom));
}

.panel {
  background: var(--midnight-panel);
  border: 1px solid var(--line);
  border-radius: 20rpx;
  box-shadow: 0 10rpx 28rpx rgba(41, 39, 44, 0.06);
}

.section-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
}

.section-title__main {
  font-size: 36rpx;
  font-weight: 700;
  color: var(--midnight-ink);
}

.section-title__sub {
  font-size: 24rpx;
  color: var(--text-soft);
}

.pill-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
}

.pill {
  padding: 12rpx 20rpx;
  border-radius: 999rpx;
  border: 1px solid var(--midnight-line);
  background: var(--midnight-panel-soft);
  color: var(--text-soft);
  font-size: 24rpx;
}

.pill--active {
  background: var(--midnight-panel-soft);
  color: var(--midnight-rose);
  border-color: var(--midnight-rose);
}

.card-stack {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 96rpx;
  border: none;
  border-radius: 20rpx;
  background: var(--midnight-coral);
  color: #fff;
  font-size: 28rpx;
  font-weight: 700;
}

.ghost-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  border-radius: 18rpx;
  background: transparent;
  border: 1px solid var(--midnight-line);
  color: var(--midnight-ink);
  font-size: 26rpx;
}

.empty-state {
  padding: 32rpx;
  text-align: center;
  color: var(--text-soft);
  font-size: 26rpx;
}
/* #endif */
</style>
