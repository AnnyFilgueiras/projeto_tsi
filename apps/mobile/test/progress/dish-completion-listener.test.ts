import { completionUpdatesKitchenAndPlan } from '../../src/app/composition/feature-ports';

const DISH = '0192f0a0-0000-7000-8000-0000000000d1';
const ITEM = '0192f0a0-0000-7000-8000-0000000000a1';

describe('completionUpdatesKitchenAndPlan (#86, #183)', () => {
  function harness(failing: readonly string[] = []) {
    const calls: string[] = [];
    const step = (name: string) => async (id: string) => {
      calls.push(`${name}:${id}`);
      if (failing.includes(name)) throw new Error(`${name} failed`);
    };
    const listener = completionUpdatesKitchenAndPlan({
      cooking: { finish: step('finish') },
      candidates: { removeByDish: step('removeCandidate') },
      routineItems: { complete: step('completeItem') },
      onRoutineChanged: () => {
        calls.push('routineChanged');
      },
    });
    return { listener, calls };
  }

  it('ends "em preparo", removes the candidate and completes the plan item', async () => {
    const { listener, calls } = harness();

    await listener.onDishCompleted(DISH, ITEM);

    expect(calls).toEqual([
      `finish:${DISH}`,
      `removeCandidate:${DISH}`,
      `completeItem:${ITEM}`,
      'routineChanged',
    ]);
  });

  it('leaves the plan alone when no item was completed', async () => {
    const { listener, calls } = harness();

    await listener.onDishCompleted(DISH, null);

    expect(calls).toEqual([`finish:${DISH}`, `removeCandidate:${DISH}`]);
  });

  it('runs every step even when an earlier one fails', async () => {
    const { listener, calls } = harness(['finish', 'removeCandidate']);

    await expect(listener.onDishCompleted(DISH, ITEM)).resolves.toBeUndefined();

    expect(calls).toEqual([
      `finish:${DISH}`,
      `removeCandidate:${DISH}`,
      `completeItem:${ITEM}`,
      'routineChanged',
    ]);
  });
});
