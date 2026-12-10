import { atom } from '@epikodelabs/streamix';
import { bindViewNotifications } from '../lib/view-notifications';

describe('bindViewNotifications', () => {
  it('forwards current and previous values and notifies attached views', () => {
    const source = atom<number>(1);
    const cdr = { markForCheck: jasmine.createSpy('markForCheck') };
    const wrapped = bindViewNotifications(source, () => new Set([cdr]));

    const emissions: Array<[number, number]> = [];
    const unsubscribe = (wrapped as any).subscribe(
      (value: number, previous: number) => {
        emissions.push([value, previous]);
      },
    );

    expect(emissions).toEqual([[1, 1]]);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    source.next(2);

    expect(emissions).toEqual([[1, 1], [2, 1]]);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(2);

    unsubscribe();
    source.next(3);
    expect(emissions).toEqual([[1, 1], [2, 1]]);
  });

  it('bridges source errors to observer subscribers and releases both channels', async () => {
    const source = atom<number>(1);
    const cdr = { markForCheck: jasmine.createSpy('markForCheck') };
    const wrapped = bindViewNotifications(source, () => new Set([cdr]));

    const values: number[] = [];
    const errors: unknown[] = [];
    const unsubscribe = (wrapped as any).subscribe({
      next: (value: number) => values.push(value),
      error: (error: unknown) => errors.push(error),
    });

    expect(values).toEqual([1]);

    source.fail(new Error('boom'));

    expect(errors.length).toBe(1);
    expect((errors[0] as Error).message).toBe('boom');

    await unsubscribe();
    source.fail(new Error('late'));

    expect(errors.length).toBe(1);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });
});
