import { createSubscription } from '@epikodelabs/streamix';
import type { ViewAttachment } from './types';

/**
 * Wraps a module data source so every value emission also notifies the views
 * attached to the module.
 *
 * Callback subscribers receive `(current, previous)` unchanged. Observer-style
 * subscribers receive the same values, and source errors are bridged from
 * Streamix's dedicated `onError` channel to the observer's `error` handler. The
 * returned subscription releases both channels.
 */
export function bindViewNotifications<T>(
  source: T,
  getAttachedViews: () => Set<ViewAttachment>
): T {
  const notifyViews = () => {
    for (const view of getAttachedViews()) {
      if (typeof view === 'function') {
        view();
        continue;
      }

      if (typeof view.markForCheck === 'function') {
        view.markForCheck();
        continue;
      }

      if (typeof view.detectChanges === 'function') {
        view.detectChanges();
      }
    }
  };

  const wrapped = Object.create(source as object);
  // `data$` is an Atom, while the callable `selectors[key]` remains a plain
  // selector function. Both delegate to the same tracked source.
  Object.defineProperty(wrapped, 'type', { value: 'atom', enumerable: true });

  wrapped.subscribe = (nextOrObserver: any) => {
    const observer =
      nextOrObserver !== null && typeof nextOrObserver === 'object'
        ? nextOrObserver
        : undefined;
    const next =
      typeof nextOrObserver === 'function'
        ? nextOrObserver
        : typeof observer?.next === 'function'
          ? (value: unknown, previous: unknown) => observer.next(value, previous)
          : undefined;

    const valueSubscription = (source as any).subscribe(
      (value: unknown, previous: unknown) => {
        if (!next) {
          notifyViews();
          return;
        }

        const result = next(value, previous);
        if (result && typeof result.then === 'function') {
          void Promise.resolve(result).finally(notifyViews);
          return result;
        }

        notifyViews();
        return result;
      }
    );

    if (!observer || typeof observer.error !== 'function') {
      return valueSubscription;
    }

    // Streamix delivers errors through the dedicated `onError` channel rather
    // than the next callback. Bridge it for observer-style subscribers and
    // return a single subscription that releases both channels.
    const errorSubscription = (source as any).onError?.((error: unknown) =>
      observer.error(error)
    );

    if (!errorSubscription) {
      return valueSubscription;
    }

    return createSubscription(async () => {
      await valueSubscription();
      await errorSubscription();
    });
  };

  return wrapped as T;
}
