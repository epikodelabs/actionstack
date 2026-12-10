/**
 * Angular integration for Actionstack: converts atoms into Angular signals.
 *
 * This entry point is the only one that depends on Angular; the core
 * `@epikodelabs/actionstack` entry is framework-agnostic.
 */
import { DestroyRef, NgZone, inject, signal } from '@angular/core';
import type { Signal, WritableSignal } from '@angular/core';
import type { Atom } from '@epikodelabs/streamix';

/**
 * Options for binding an atom to an Angular signal.
 *
 * @template T The atom value type.
 */
export interface AtomToSignalOptions<T> {
  /** Value exposed before the atom emits. */
  initialValue?: T;
  /** Scope that unsubscribes when destroyed; defaults to the injection context. */
  destroyRef?: DestroyRef;
  /** Zone used to deliver emissions; defaults to the injection context. */
  zone?: NgZone;
  /** Handles source errors; defaults to `console.error`. */
  onError?: (error: unknown) => void;
}

function tryInjectDestroyRef(): DestroyRef | undefined {
  try {
    return inject(DestroyRef);
  } catch {
    return undefined;
  }
}

function tryInjectZone(): NgZone | undefined {
  try {
    return inject(NgZone);
  } catch {
    return undefined;
  }
}

/**
 * Converts a Streamix atom into a read-only Angular signal.
 *
 * The subscription runs inside the provided (or injected) zone and is released
 * when the destroy scope is destroyed.
 *
 * @param source Atom to observe.
 * @param options Binding options.
 * @returns A signal that tracks the atom's current value.
 */
export function atomToSignal<T>(
  source: Atom<T>,
  options: AtomToSignalOptions<T> = {}
): Signal<T | undefined> {
  const state: WritableSignal<T | undefined> = signal(options.initialValue);
  const zone = options.zone ?? tryInjectZone();
  const unsubscribe = source.subscribe((value) => {
    if (zone) {
      zone.run(() => {
        state.set(value);
      });
      return;
    }

    state.set(value);
  });

  const unsubscribeError =
    typeof (source as any).onError === 'function'
      ? (source as any).onError((error: unknown) => {
          if (zone) {
            zone.run(() => {
              if (options.onError) {
                options.onError(error);
                return;
              }

              console.error(error);
            });
            return;
          }

          if (options.onError) {
            options.onError(error);
            return;
          }

          console.error(error);
        })
      : undefined;

  const destroyRef = options.destroyRef ?? tryInjectDestroyRef();
  destroyRef?.onDestroy(() => {
    unsubscribe();
    if (typeof unsubscribeError === 'function') {
      unsubscribeError();
    }
  });

  return state.asReadonly();
}
