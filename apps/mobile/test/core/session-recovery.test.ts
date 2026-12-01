import { createSessionRecovery } from '../../src/app/composition/session-recovery';

function setup() {
  const calls: string[] = [];
  const step = (name: string) =>
    jest.fn(async () => {
      calls.push(name);
    });
  const deps = {
    markLost: step('markLost'),
    clearAccountCopy: step('clearAccountCopy'),
    syncReminders: step('syncReminders'),
    resetMemory: jest.fn(() => {
      calls.push('resetMemory');
    }),
  };
  return { calls, deps, recovery: createSessionRecovery(deps) };
}

describe('SessionRecovery (#168)', () => {
  it('marks, clears the copy, reschedules reminders and resets memory, in that order', async () => {
    const { calls, recovery } = setup();

    await recovery.restart();

    expect(calls).toEqual(['markLost', 'clearAccountCopy', 'syncReminders', 'resetMemory']);
  });

  it('raises the notice only once the restart finished, and notifies subscribers', async () => {
    const { recovery } = setup();
    const listener = jest.fn();
    recovery.subscribe(listener);

    const restarting = recovery.restart();
    expect(recovery.ended()).toBe(false);
    await restarting;

    expect(recovery.ended()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('runs one restart for concurrent requests', async () => {
    const { deps, recovery } = setup();

    await Promise.all([recovery.restart(), recovery.restart(), recovery.restart()]);

    expect(deps.clearAccountCopy).toHaveBeenCalledTimes(1);
  });

  it('does nothing more while the notice is up (every remote call after a loss asks again)', async () => {
    const { deps, recovery } = setup();

    await recovery.restart();
    await recovery.restart();

    expect(deps.clearAccountCopy).toHaveBeenCalledTimes(1);
  });

  it('can be retried after a failure, without raising the notice', async () => {
    const { deps, recovery } = setup();
    deps.clearAccountCopy.mockRejectedValueOnce(new Error('disk'));

    await expect(recovery.restart()).rejects.toThrow('disk');
    expect(recovery.ended()).toBe(false);

    await recovery.restart();
    expect(recovery.ended()).toBe(true);
    expect(deps.clearAccountCopy).toHaveBeenCalledTimes(2);
  });

  it('acknowledge lowers the notice, so a later loss restarts again', async () => {
    const { deps, recovery } = setup();
    const listener = jest.fn();
    recovery.subscribe(listener);
    await recovery.restart();

    recovery.acknowledge();
    expect(recovery.ended()).toBe(false);
    await recovery.restart();

    expect(deps.clearAccountCopy).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('stops notifying after unsubscribe', async () => {
    const { recovery } = setup();
    const listener = jest.fn();
    recovery.subscribe(listener)();

    await recovery.restart();

    expect(listener).not.toHaveBeenCalled();
  });
});
