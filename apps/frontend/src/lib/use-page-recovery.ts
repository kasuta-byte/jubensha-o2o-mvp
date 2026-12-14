import { onShow, onHide, onUnload } from '@dcloudio/uni-app';
import { onConnectionRecovery } from './connection-recovery';
import { sessionSnapshot, isCurrentSession } from './session';

export function usePageRecovery(read: () => void | Promise<unknown>) {
  let remove: (() => void) | undefined;
  let shown = false;
  const hide = () => { remove?.(); remove = undefined; };
  onShow(() => {
    hide();
    remove = onConnectionRecovery(read);
    // App onShow can precede page onShow, while this page is unsubscribed.
    const current = sessionSnapshot();
    const registration = remove;
    if (shown) void Promise.resolve().then(() => {
      if (remove === registration && current.token && isCurrentSession(current)) return read();
    }).catch(() => undefined);
    shown = true;
  });
  onHide(hide);
  onUnload(hide);
}
