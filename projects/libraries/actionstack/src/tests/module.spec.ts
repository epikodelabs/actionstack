import {
  action,
  createModule,
  createStore,
  populateStore,
  registerModule,
  selector,
  thunk,
  unregisterModule,
} from "@epikodelabs/actionstack";

describe("module", () => {
  it("namespaces action creator types and dispatches via module.actions", () => {
    const dispatch = jasmine.createSpy("dispatch").and.resolveTo(undefined);
    const store: any = {
      dispatch,
      select: () => {
        throw new Error("select not used");
      },
      unloadModule: async () => {},
    };

    const mod = createModule({
      slice: "counter",
      initialState: { value: 0 },
      actions: {
        set: action("SET", (_state: any, payload: number) => ({ value: payload })),
      },
    });

    mod.configure(store);

    const returned = (mod.actions as any).set(5);
    expect(returned).toBeInstanceOf(Promise);
    expect(dispatch).toHaveBeenCalledWith({ type: "counter/SET", payload: 5 });
    expect(String((mod.actions as any).set)).toBe("counter/SET");
  });

  it("namespaces thunk triggers and thunk type", () => {
    const dispatch = jasmine.createSpy("dispatch").and.resolveTo(undefined);
    const store: any = {
      dispatch,
      select: () => {
        throw new Error("select not used");
      },
      unloadModule: async () => {},
    };

    const run = thunk(
      "IGNORED_ORIGINAL_TYPE",
      () => async () => {},
      ["PING", "other/ALREADY_NAMESPACED"]
    );

    const mod = createModule({
      slice: "feature",
      initialState: {},
      actions: { run },
    });

    mod.configure(store);

    expect((mod.actions as any).run.triggers).toEqual([
      "feature/PING",
      "other/ALREADY_NAMESPACED",
    ]);

    const returned = (mod.actions as any).run();
    expect(returned).toBeInstanceOf(Promise);
    const dispatched = dispatch.calls.mostRecent().args[0];
    expect(dispatched.type).toBe("feature/IGNORED_ORIGINAL_TYPE");
  });

  it("destroy() unloads by default and disables actions until reconfigured", async () => {
    const dispatch = jasmine.createSpy("dispatch");
    const unloadModule = jasmine.createSpy("unloadModule").and.resolveTo();

    const store: any = { dispatch, select: () => ({}), unloadModule };
    const mod = createModule({
      slice: "tmp",
      initialState: { value: 0 },
      actions: { set: action("SET", (s: any, v: number) => ({ value: v })) },
    });

    mod.configure(store);
    mod.destroy();

    expect(unloadModule).toHaveBeenCalledWith(mod, true);
    await expectAsync((mod.actions as any).set(1))
      .toBeRejectedWithError(/cannot be dispatched before configuration/i);
  });

  it("destroy(false) does not unload from store", () => {
    const unloadModule = jasmine.createSpy("unloadModule").and.resolveTo();
    const store: any = { dispatch: () => {}, select: () => ({}), unloadModule };

    const mod = createModule({
      slice: "tmp2",
      initialState: {},
      actions: {},
    });
    mod.configure(store);
    mod.destroy(false);

    expect(unloadModule).not.toHaveBeenCalled();
  });

  it("blocks reconfigure while destroy is still in progress", async () => {
    let finishUnload!: () => void;
    const unloadModule = jasmine
      .createSpy("unloadModule")
      .and.callFake(
        () =>
          new Promise<void>((resolve) => {
            finishUnload = resolve;
          })
      );
    const store: any = { dispatch: () => {}, select: () => ({}), unloadModule };

    const mod = createModule({
      slice: "pending-destroy",
      initialState: {},
      actions: {},
    });

    mod.configure(store);
    const destruction = mod.destroy();

    expect(() => mod.configure(store)).toThrowError(/destruction is in progress/i);

    finishUnload();
    await destruction;

    expect(() => mod.configure(store)).not.toThrow();
  });

  it("registerModule chooses loadModule vs populate", () => {
    const loadModule = jasmine.createSpy("loadModule").and.resolveTo();
    const populate = jasmine.createSpy("populate").and.resolveTo();
    const store: any = { loadModule, populate };

    const m1 = createModule({ slice: "m1", initialState: {}, actions: {} });
    const m2 = createModule({ slice: "m2", initialState: {}, actions: {} });

    registerModule(store, m1);
    expect(loadModule).toHaveBeenCalledWith(m1);
    expect(populate).not.toHaveBeenCalled();

    loadModule.calls.reset();
    registerModule(store, m1, m2);
    expect(populate).toHaveBeenCalledWith(m1, m2);
  });

  it("unregisterModule supports clearState as first or last arg", () => {
    const unloadModule = jasmine.createSpy("unloadModule").and.resolveTo();
    const store: any = { unloadModule };

    const m1 = createModule({ slice: "u1", initialState: {}, actions: {} });
    const m2 = createModule({ slice: "u2", initialState: {}, actions: {} });

    unregisterModule(store, m1, m2);
    expect(unloadModule.calls.allArgs()).toEqual([
      [m1, true],
      [m2, true],
    ]);

    unloadModule.calls.reset();
    unregisterModule(store, false, m1, m2);
    expect(unloadModule.calls.allArgs()).toEqual([
      [m1, false],
      [m2, false],
    ]);

    unloadModule.calls.reset();
    unregisterModule(store, m1, m2, false);
    expect(unloadModule.calls.allArgs()).toEqual([
      [m1, false],
      [m2, false],
    ]);
  });

  it("populateStore delegates to store.populate across multiple modules", () => {
    const populate = jasmine.createSpy("populate").and.resolveTo();
    const store: any = { populate };

    const m1 = createModule({ slice: "p1", initialState: {}, actions: {} });
    const m2 = createModule({ slice: "p2", initialState: {}, actions: {} });

    const result = populateStore(store, m1, m2);

    expect(populate).toHaveBeenCalledWith(m1, m2);
    expect(result).toEqual([m1, m2]);
  });

  describe("data", () => {
    function nextValue<T>(stream: any): Promise<T> {
      return new Promise<T>((resolve) => {
        let unsubscribe = () => {};
        unsubscribe = stream.subscribe((v: T) => {
          queueMicrotask(() => {
            unsubscribe();
            resolve(v);
          });
        });
      });
    }

    it("emits selected values and completes when module is unloaded", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "mdata",
        initialState: { count: 0 },
        actions: {
          inc: action("INC", (state: any) => ({ count: (state?.count ?? 0) + 1 })),
        },
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      expect(await nextValue<number>(mod.data$.count)).toBe(0);
      await store.dispatch({ type: "mdata/INC" });
      expect(await nextValue<number>(mod.data$.count)).toBe(1);

      const stream = mod.data$.count;

      const sub = stream.subscribe(() => {});

      await store.unloadModule(mod, true);
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(stream.disposed).toBeTrue();
      sub();
    });

    it("exposes data$ atoms before the module is configured", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "preconfigured",
        initialState: { count: 2 },
        actions: {
          inc: action("INC", (state: any) => ({ count: (state?.count ?? 0) + 1 })),
        },
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      const stream = mod.data$.count;
      const firstValue = nextValue<number>(stream);

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      expect(await firstValue).toBe(2);
      await store.dispatch({ type: "preconfigured/INC" });
      expect(await nextValue<number>(stream)).toBe(3);
    });

    it("creates fresh data$ atoms after unload and reload", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "reconfigured",
        initialState: { count: 4 },
        actions: {
          inc: action("INC", (state: any) => ({ count: (state?.count ?? 0) + 1 })),
        },
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      const firstLifecycleStream = mod.data$.count;

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });
      expect(await nextValue<number>(firstLifecycleStream)).toBe(4);

      await store.unloadModule(mod, true);
      expect(firstLifecycleStream.disposed).toBeTrue();
      expect(mod.destroyed).toBeTrue();

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      const secondLifecycleStream = mod.data$.count;
      expect(secondLifecycleStream).not.toBe(firstLifecycleStream);
      expect(await nextValue<number>(secondLifecycleStream)).toBe(4);
      await store.dispatch({ type: "reconfigured/INC" });
      expect(await nextValue<number>(secondLifecycleStream)).toBe(5);
    });

    it("selects nested slices for data streams", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "nest/child",
        initialState: { value: 1 },
        actions: {
          set: action("SET", (_s: any, v: number) => ({ value: v })),
        },
        selectors: {
          value: selector((s: any) => s.value),
        },
      });

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      expect(await nextValue<number>(mod.data$.value)).toBe(1);

      await store.dispatch({ type: "nest/child/SET", payload: 5 });
      expect(await nextValue<number>(mod.data$.value)).toBe(5);
    });

    it("notifies attached views after selector emissions", async () => {
      const store = createStore<any>();
      const cdr = {
        markForCheck: jasmine.createSpy("markForCheck"),
      };

      const mod = createModule({
        slice: "view-bound",
        initialState: { count: 0 },
        actions: {
          inc: action("INC", (state: any) => ({ count: (state?.count ?? 0) + 1 })),
        },
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      mod.attachView(cdr);
      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      const values: number[] = [];
      const unsubscribe = mod.data$.count.subscribe((value: number) => {
        values.push(value);
      });

      expect(values).toEqual([0]);
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

      await store.dispatch({ type: "view-bound/INC" });

      expect(values).toEqual([0, 1]);
      expect(cdr.markForCheck).toHaveBeenCalledTimes(2);

      unsubscribe();
    });

    it("forwards previous values to data$ callback subscribers", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "previous-values",
        initialState: { count: 0 },
        actions: {
          inc: action("INC", (state: any) => ({ count: (state?.count ?? 0) + 1 })),
        },
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      const emissions: Array<[number, unknown]> = [];
      const unsubscribe = mod.data$.count.subscribe(
        (value: number, previous: unknown) => {
          emissions.push([value, previous]);
        },
      );

      expect(emissions.length).toBe(1);
      expect(emissions[0][0]).toBe(0);

      await store.dispatch({ type: "previous-values/INC" });

      expect(emissions[emissions.length - 1]).toEqual([1, 0]);
      unsubscribe();
    });

    it("provides current selector state after resubscribing", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "resubscribe",
        initialState: { count: 0 },
        actions: {
          inc: action("INC", (state: any) => ({ count: (state?.count ?? 0) + 1 })),
        },
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      const stream = mod.data$.count;
      const firstValues: number[] = [];
      const unsubscribeFirst = stream.subscribe((value: number) => {
        firstValues.push(value);
      });

      expect(firstValues).toEqual([0]);
      unsubscribeFirst();

      await store.dispatch({ type: "resubscribe/INC" });

      const secondValues: number[] = [];
      const unsubscribeSecond = stream.subscribe((value: number) => {
        secondValues.push(value);
      });

      expect(secondValues).toEqual([1]);
      unsubscribeSecond();
    });

    it("stops notifying detached views", async () => {
      const store = createStore<any>();
      const cdr = {
        markForCheck: jasmine.createSpy("markForCheck"),
      };

      const mod = createModule({
        slice: "detached-view",
        initialState: { count: 1 },
        actions: {},
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      mod.attachView(cdr);
      mod.detachView(cdr);
      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      expect(await nextValue<number>(mod.data$.count)).toBe(1);
      expect(cdr.markForCheck).not.toHaveBeenCalled();
    });

    it("exposes module.selectors as plain root selectors", async () => {
      const store = createStore<any>();

      const mod = createModule({
        slice: "selectors/plain",
        initialState: { value: 3 },
        selectors: {
          value: selector((s: any) => s.value),
        },
        actions: {},
      });

      await store.loadModule(mod);
      await store.dispatch({ type: "TEST/FLUSH" });

      expect((mod.selectors as any).value({ selectors: { plain: { value: 3 } } })).toBe(3);
    });

  });

  describe("errors", () => {
    it("throws when a selector is not a function", () => {
      expect(() =>
        createModule({
          slice: "badsel",
          initialState: {},
          actions: {},
          selectors: {
            bad: 123 as any,
          },
        })
      ).toThrowError(/must be a function/i);
    });

    it("throws when a selector is declared as a zero-arg factory", () => {
      expect(() =>
        createModule({
          slice: "legacy-selector",
          initialState: {},
          actions: {},
          selectors: {
            bad: (() => (_state: any) => "x") as any,
          },
        })
      ).toThrowError(/selector factories are not supported/i);
    });

    it("disposes data$ atoms when the store becomes unavailable", () => {
      const store: any = {
        dispatch: () => {},
        select: () => {
          throw new Error("select not used");
        },
        unloadModule: async () => {},
      };

      const mod = createModule({
        slice: "nostore",
        initialState: { count: 0 },
        actions: {},
        selectors: {
          count: selector((s: any) => s.count),
        },
      });

      const stream = mod.data$.count;
      mod.configure(store);
      expect(stream.disposed).toBeFalse();

      mod.destroy(false);
      expect(stream.disposed).toBeTrue();
    });

    it("registerModule returns early when no modules are provided", () => {
      const loadModule = jasmine.createSpy("loadModule");
      const populate = jasmine.createSpy("populate");
      const store: any = { loadModule, populate };

      const result = registerModule(store);
      expect(result).toEqual([]);
      expect(loadModule).not.toHaveBeenCalled();
      expect(populate).not.toHaveBeenCalled();
    });

    it("unregisterModule returns early when no modules are provided", () => {
      const unloadModule = jasmine.createSpy("unloadModule");
      const store: any = { unloadModule };

      const result = unregisterModule(store);
      expect(result).toEqual([]);
      expect(unloadModule).not.toHaveBeenCalled();
    });
  });

  it("namespaces thunk triggers while preserving predicate triggers", () => {
    const dispatch = jasmine.createSpy("dispatch");
    const store: any = {
      dispatch,
      select: () => {
        throw new Error("select not used");
      },
      unloadModule: async () => {},
    };

    const pred = (a: any) => a?.type === "PING";

    const run = thunk(
      "IGNORED_ORIGINAL_TYPE",
      () => async () => {},
      ["PONG", pred]
    );

    const mod = createModule({
      slice: "feature2",
      initialState: {},
      actions: { run },
    });

    mod.configure(store);

    expect((mod.actions as any).run.triggers).toEqual(["feature2/PONG", pred]);
  });

  it("selectSlice returns undefined when root state is missing", () => {
    const store: any = {
      dispatch: () => {},
      select: () => {
        throw new Error("select not used");
      },
      unloadModule: async () => {},
    };

    const mod = createModule({
      slice: "missing/path",
      initialState: {},
      actions: {},
      selectors: {
        v: selector((s: any) => s?.v),
      },
    });

    mod.configure(store);
    expect((mod.selectors as any).v(undefined)).toBeUndefined();
  });
});
