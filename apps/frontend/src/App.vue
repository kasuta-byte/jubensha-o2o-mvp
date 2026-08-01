<script setup lang="ts">
import { onLaunch } from "@dcloudio/uni-app";

onLaunch(() => {
  console.log("Jubensha app launch");
});
</script>

<style>
:root,
page {
  --bg-ink: #0f1724;
  --bg-soft: #f6efe5;
  --card: #fff8ef;
  --line: rgba(15, 23, 36, 0.08);
  --text-main: #102033;
  --text-soft: #5c6777;
  --accent: #d0603a;
  --accent-deep: #742d1d;
  --gold: #d8a95f;
  --mint: #7ebca4;
  background:
    radial-gradient(circle at top right, rgba(216, 169, 95, 0.2), transparent 34%),
    linear-gradient(180deg, #f8f1e7 0%, #f4eee6 40%, #f8f4ef 100%);
  color: var(--text-main);
  font-family: "Trebuchet MS", "Segoe UI", sans-serif;
}

view,
text,
button,
input,
textarea {
  box-sizing: border-box;
}

.page-shell {
  min-height: 100vh;
  padding: 28rpx 24rpx 48rpx;
}

.panel {
  background: rgba(255, 248, 239, 0.88);
  border: 1px solid var(--line);
  border-radius: 28rpx;
  box-shadow: 0 16rpx 40rpx rgba(34, 26, 18, 0.08);
}

.section-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20rpx;
}

.section-title__main {
  font-size: 38rpx;
  font-weight: 700;
  color: var(--accent-deep);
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
  border: 1px solid rgba(116, 45, 29, 0.12);
  background: rgba(255, 255, 255, 0.66);
  color: var(--text-soft);
  font-size: 24rpx;
}

.pill--active {
  background: var(--accent-deep);
  color: #fff8ef;
  border-color: var(--accent-deep);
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
  min-height: 84rpx;
  border: none;
  border-radius: 22rpx;
  background: linear-gradient(135deg, var(--accent) 0%, var(--accent-deep) 100%);
  color: #fff8ef;
  font-size: 28rpx;
  font-weight: 700;
}

.ghost-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 78rpx;
  border-radius: 22rpx;
  background: transparent;
  border: 1px solid rgba(16, 32, 51, 0.14);
  color: var(--text-main);
  font-size: 26rpx;
}

.empty-state {
  padding: 32rpx;
  text-align: center;
  color: var(--text-soft);
  font-size: 26rpx;
}
</style>
