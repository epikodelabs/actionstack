import {
  selector,
  selectorAsync,
  selectStream,
  selectStreamAsync
} from '@epikodelabs/actionstack';
import { atom } from '@epikodelabs/streamix';

interface TestState {
  user: {
    name: string;
    age: number;
    address: {
      city: string;
      zip: string;
    };
  };
  products: Array<{ id: number; name: string; price: number }>;
  count: number;
}

const mockState: TestState = {
  user: {
    name: 'John Doe',
    age: 30,
    address: {
      city: 'New York',
      zip: '10001',
    },
  },
  products: [
    { id: 1, name: 'Product A', price: 100 },
    { id: 2, name: 'Product B', price: 200 },
  ],
  count: 5,
};

describe('selector', () => {
  it('should work as identity selector with single function', () => {
    const selectUser = selector((state: TestState) => state.user);
    const result = selectUser(mockState);
    expect(result).toEqual(mockState.user);
  });

  it('should preserve null and only normalize undefined', () => {
    const selectNull = selector((_state: TestState) => null as any);
    const selectUndefined = selector((_state: TestState) => undefined as any);
    expect(selectNull(mockState)).toBeNull();
    expect(selectUndefined(mockState)).toBeUndefined();
  });

  it('should return undefined when selector throws', () => {
    const bad = selector((_state: TestState) => {
      throw new Error('boom');
    });
    expect(bad(mockState)).toBeUndefined();
  });

  it('should create derived selector with two inputs and projector', () => {
    const selectUserName = selector(
      (state: TestState) => state.user,
      (user) => user.name
    );
    const result = selectUserName(mockState);
    expect(result).toBe('John Doe');
  });

  it('should create derived selector with multiple inputs', () => {
    const selectProducts = (state: TestState) => state.products;
    const selectCount = (state: TestState) => state.count;
    const selectExpensiveProducts = selector(
      selectProducts,
      selectCount,
      (products: any, count: any) => products.filter((p: any) => p.price > count * 10)
    );
    const result = selectExpensiveProducts(mockState);
    expect(result).toEqual([
      { id: 1, name: 'Product A', price: 100 },
      { id: 2, name: 'Product B', price: 200 },
    ]);
  });

  it('should compose selectors', () => {
    const selectUser = selector((state: TestState) => state.user);
    const selectUserAge = selector(selectUser, (user) => user.age);
    const result = selectUserAge(mockState);
    expect(result).toBe(30);
  });

  it('should handle complex projections', () => {
    const selectUser = (state: TestState) => state.user;
    const selectCount = (state: TestState) => state.count;
    const selectUserSummary = selector(
      selectUser,
      selectCount,
      (user: any, count: any) => ({
        name: user.name,
        age: user.age,
        city: user.address.city,
        multiplier: count * 2,
      })
    );
    const result = selectUserSummary(mockState);
    expect(result).toEqual({
      name: 'John Doe',
      age: 30,
      city: 'New York',
      multiplier: 10,
    });
  });

  it('should pass null inputs to the projector and skip undefined inputs', () => {
    const projector = jasmine.createSpy('projector').and.callFake((value: unknown) => value);

    const selectNull = selector(
      (_state: TestState) => null as any,
      (_state: TestState) => 1,
      projector as any
    );

    expect(selectNull(mockState)).toBeNull();
    expect(projector).toHaveBeenCalledWith(null, 1);

    const skipped = jasmine.createSpy('skipped').and.callFake(() => 'x');
    const selectUndefined = selector(
      (_state: TestState) => undefined as any,
      (_state: TestState) => 1,
      skipped as any
    );

    expect(selectUndefined(mockState)).toBeUndefined();
    expect(skipped).not.toHaveBeenCalled();
  });
});

describe('selectorAsync', () => {
  it('should work as async identity selector with single function', async () => {
    const selectUser = selectorAsync((state: TestState) => state.user);
    const result = await selectUser(mockState);
    expect(result).toEqual(mockState.user);
  });

  it('should preserve null from an async selector and normalize undefined', async () => {
    const selectNull = selectorAsync(async (_state: TestState) => null as any);
    const selectUndefined = selectorAsync(async (_state: TestState) => undefined as any);
    expect(await selectNull(mockState)).toBeNull();
    expect(await selectUndefined(mockState)).toBeUndefined();
  });

  it('should return undefined when single selector throws', async () => {
    const bad = selectorAsync((_state: TestState) => {
      throw new Error('boom');
    });
    expect(await bad(mockState)).toBeUndefined();
  });

  it('should create async derived selector with projector', async () => {
    const selectUserDetails = selectorAsync(
      (state: TestState) => state.user,
      async (user) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        return `${user.name} (${user.age})`;
      }
    );
    const result = await selectUserDetails(mockState);
    expect(result).toBe('John Doe (30)');
  });

  it('should handle multiple inputs with async projector', async () => {
    const selectProducts = (state: TestState) => state.products;
    const selectCount = (state: TestState) => state.count;
    const selectEnrichedProducts = selectorAsync(
      selectProducts,
      selectCount,
      async (products: any, count: any) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        return products.map((p: any) => ({
          ...p,
          discounted: p.price * (count / 10),
        }));
      }
    );
    const result = await selectEnrichedProducts(mockState);
    expect(result).toEqual([
      { id: 1, name: 'Product A', price: 100, discounted: 50 },
      { id: 2, name: 'Product B', price: 200, discounted: 100 },
    ]);
  });

  it('should handle errors in async projector', async () => {
    const selectWithError = selectorAsync(
      (state: TestState) => state.user,
      async () => {
        throw new Error('Async error');
      }
    );

    await expectAsync(selectWithError(mockState)).toBeRejectedWithError('Async error');
  });

  it('should return undefined when any input selector returns nullish (async projector not called)', async () => {
    const projector = jasmine
      .createSpy('projector')
      .and.callFake(async () => 'x');

    const select = selectorAsync(
      (_state: TestState) => undefined as any,
      (_state: TestState) => 1,
      projector as any
    );

    expect(await select(mockState)).toBeUndefined();
    expect(projector).not.toHaveBeenCalled();
  });
});

describe('selectStream', () => {
  let stateSubject: ReturnType<typeof atom<TestState>>;

  beforeEach(() => {
    stateSubject = atom<TestState>(mockState);
  });

  afterEach(() => {
    stateSubject.dispose();
  });

  it('should emit derived values when state changes', (done) => {
    const selectCount = selector((state: TestState) => state.count);
    const stream = selectStream(selectCount, stateSubject);

    const values: number[] = [];
    let subscription = () => {};
    subscription = stream.subscribe((value: number) => {
      values.push(value);
      if (values.length === 2) {
        expect(values).toEqual([5, 10]);
        queueMicrotask(() => subscription());
        done();
      }
    });

    setTimeout(() => {
      stateSubject.next({ ...mockState, count: 10 });
    }, 10);
  });

  it('should replay the current selected value after resubscribing', () => {
    const selectCount = selector((state: TestState) => state.count);
    const stream = selectStream(selectCount, stateSubject);

    const firstValues: number[] = [];
    const firstSubscription = stream.subscribe((value: number) => {
      firstValues.push(value);
    });

    expect(firstValues).toEqual([5]);
    firstSubscription();

    stateSubject.next({ ...mockState, count: 9 });

    const secondValues: number[] = [];
    const secondSubscription = stream.subscribe((value: number) => {
      secondValues.push(value);
    });

    expect(secondValues).toEqual([9]);
    expect(stream.disposed).toBeFalse();
    secondSubscription();
  });

  it('should react to nested selector values', (done) => {
    const selectUserName = selector(
      (state: TestState) => state.user,
      (user) => user.name
    );
    const stream = selectStream(selectUserName, stateSubject);

    const values: string[] = [];
    let subscription = () => {};
    subscription = stream.subscribe((value: string) => {
      values.push(value);
      if (values.length === 3) {
        expect(values).toEqual(['John Doe', 'John Doe', 'Jane Doe']);
        queueMicrotask(() => subscription());
        done();
      }
    });

    setTimeout(() => stateSubject.next(mockState), 10);
    setTimeout(
      () =>
        stateSubject.next({
          ...mockState,
          user: { ...mockState.user, name: 'Jane Doe' },
        }),
      20
    );
  });
});

describe('selectStreamAsync', () => {
  let stateSubject: ReturnType<typeof atom<TestState>>;

  beforeEach(() => {
    stateSubject = atom<TestState>(mockState);
  });

  afterEach(() => {
    stateSubject.dispose();
  });

  it('should emit derived values from async selectors', (done) => {
    const selectAsync = selectorAsync(
      (state: TestState) => state.count,
      async (count) => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return count * 2;
      }
    );
    const stream = selectStreamAsync(selectAsync, stateSubject);

    const values: number[] = [];
    let subscription = () => {};
    subscription = stream.subscribe((value: number) => {
      values.push(value);
      if (values.length === 2) {
        expect(values).toEqual([10, 20]);
        queueMicrotask(() => subscription());
        done();
      }
    });

    setTimeout(() => {
      stateSubject.next({ ...mockState, count: 10 });
    }, 50);
  });

  it('should warn and emit undefined for async errors', (done) => {
    const warnSpy = spyOn(console, 'warn').and.stub();
    const selectWithError = selectorAsync(
      (state: TestState) => state.count,
      async () => {
        throw new Error('Async stream error');
      }
    );
    const stream = selectStreamAsync(selectWithError, stateSubject);

    let subscription = () => {};
    subscription = stream.subscribe((value: number | undefined) => {
      try {
        expect(value).toBeUndefined();
        expect(warnSpy).toHaveBeenCalled();
      } finally {
        queueMicrotask(() => subscription());
        done();
      }
    });
  });
});

describe('selectors integration', () => {
  it('should work with nested slice selectors', () => {
    interface RootState {
      feature: TestState;
    }

    const rootState: RootState = { feature: mockState };

    const selectCountFromSlice = selector((state: TestState) => state.count);
    const selectCount = (rootState: RootState) =>
      selectCountFromSlice(rootState.feature);

    const result = selectCount(rootState);
    expect(result).toBe(5);
  });
});