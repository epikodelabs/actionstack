import type { Action, AsyncReducer } from '@epikodelabs/actionstack';

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function')
  ) {
    return value;
  }

  if (seen.has(value as object)) {
    return value;
  }
  seen.add(value as object);

  Object.freeze(value);

  const isFunction = typeof value === 'function';
  for (const prop of Object.getOwnPropertyNames(value)) {
    if (
      !Object.prototype.hasOwnProperty.call(value, prop) ||
      (isFunction &&
        (prop === 'caller' || prop === 'callee' || prop === 'arguments'))
    ) {
      continue;
    }

    // Read through the descriptor so accessor properties are never invoked.
    const descriptor = Object.getOwnPropertyDescriptor(value, prop);
    if (descriptor && 'value' in descriptor) {
      deepFreeze(descriptor.value, seen);
    }
  }

  return value;
}

/**
 * Meta-reducer that deep-freezes state and action payloads.
 *
 * @deprecated The store already freezes committed snapshots when
 * `preserveImmutableState` is enabled (the default). This wrapper is kept for
 * legacy reducer-only pipelines; it is incompatible with draft-based global
 * reducers, where `state` is a `MutationBatch` draft that cannot be frozen.
 *
 * @param reducer - The reducer to wrap.
 * @returns A reducer that freezes its inputs and result.
 */
export function storeFreeze(reducer: AsyncReducer): AsyncReducer {
  return async function freeze(state: any, action: Action<any>) {
    state = state || {};
    deepFreeze(state);

    if (action.payload) {
      deepFreeze(action.payload);
    }

    const nextState = await reducer(state, action);
    deepFreeze(nextState);
    return nextState;
  };
}
