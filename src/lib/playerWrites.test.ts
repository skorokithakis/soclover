import { describe, expect, it, vi } from "vitest";
import { PlayerWriteQueue } from "./playerWrites";

interface Change {
  value: number;
  extra?: string;
}

function deferred<Record>(): {
  promise: Promise<Record>;
  resolve: (record: Record) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (record: Record) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Record>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, resolve, reject };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("PlayerWriteQueue", () => {
  it("writes one change at a time and merges the waiting changes", async () => {
    const firstWrite = deferred<{ value: number }>();
    const secondWrite = deferred<{ value: number }>();
    const write = vi
      .fn<(change: Change) => Promise<{ value: number }>>()
      .mockReturnValueOnce(firstWrite.promise)
      .mockReturnValueOnce(secondWrite.promise);
    const apply = vi.fn();
    const onDrain = vi.fn();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write,
      apply,
      onDrain,
    });

    const first = queue.enqueue({ value: 1 });
    const second = queue.enqueue({ value: 2 });
    const third = queue.enqueue({ value: 3 });

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenNthCalledWith(1, { value: 1 });

    firstWrite.resolve({ value: 1 });
    await settle();

    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenNthCalledWith(2, { value: 3 });
    expect(apply).not.toHaveBeenCalled();

    secondWrite.resolve({ value: 3 });
    await settle();

    await expect(first).resolves.toEqual({ value: 1 });
    await expect(second).resolves.toEqual({ value: 3 });
    await expect(third).resolves.toEqual({ value: 3 });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ value: 3 });
    expect(onDrain).toHaveBeenCalledWith({
      skippedEvent: false,
      error: null,
    });
  });

  it("reports a skipped event once the last write drains", async () => {
    const write = deferred<{ value: number }>();
    const onDrain = vi.fn();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write: () => write.promise,
      apply: vi.fn(),
      onDrain,
    });

    const result = queue.enqueue({ value: 1 });
    queue.markEventSkipped();
    write.resolve({ value: 1 });
    await settle();

    await expect(result).resolves.toEqual({ value: 1 });
    expect(onDrain).toHaveBeenCalledWith({
      skippedEvent: true,
      error: null,
    });
  });

  it("rejects queued work after a failure and accepts the next write", async () => {
    const failed = deferred<{ value: number }>();
    const next = deferred<{ value: number }>();
    const write = vi
      .fn<(change: Change) => Promise<{ value: number }>>()
      .mockReturnValueOnce(failed.promise)
      .mockReturnValueOnce(next.promise);
    const onDrain = vi.fn();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write,
      apply: vi.fn(),
      onDrain,
    });

    const first = queue.enqueue({ value: 1 });
    const queued = queue.enqueue({ value: 2 });
    const firstResult = expect(first).rejects.toThrow("offline");
    const queuedResult = expect(queued).rejects.toThrow("offline");

    failed.reject(new Error("offline"));
    await firstResult;
    await queuedResult;
    await settle();

    expect(onDrain).toHaveBeenCalledWith({
      skippedEvent: false,
      error: expect.any(Error),
    });

    const retried = queue.enqueue({ value: 3 });
    next.resolve({ value: 3 });
    await expect(retried).resolves.toEqual({ value: 3 });
    expect(write).toHaveBeenNthCalledWith(2, { value: 3 });
  });

  it("merges waiting changes with the merge rule instead of shallowly", async () => {
    const firstWrite = deferred<{ value: number }>();
    const secondWrite = deferred<{ value: number }>();
    const write = vi
      .fn<(change: Change) => Promise<{ value: number }>>()
      .mockReturnValueOnce(firstWrite.promise)
      .mockReturnValueOnce(secondWrite.promise);
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write,
      merge: (pending, next) => ({
        value: next.value,
        extra: next.extra ?? pending?.extra,
      }),
      apply: vi.fn(),
      onDrain: vi.fn(),
    });

    const first = queue.enqueue({ value: 1, extra: "first" });
    const second = queue.enqueue({ value: 2 });
    const third = queue.enqueue({ value: 3, extra: "third" });

    firstWrite.resolve({ value: 1 });
    await settle();

    expect(write).toHaveBeenNthCalledWith(2, { value: 3, extra: "third" });

    secondWrite.resolve({ value: 3 });
    await expect(first).resolves.toEqual({ value: 1 });
    await expect(second).resolves.toEqual({ value: 3 });
    await expect(third).resolves.toEqual({ value: 3 });
  });

  it("resolves a refused write and still reads the stored record", async () => {
    const write = vi
      .fn<(change: Change) => Promise<{ value: number }>>()
      .mockRejectedValue(new Error("refused"));
    const apply = vi.fn();
    const onDrain = vi.fn();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write,
      isRefusal: (change, error) =>
        change.value === 1 &&
        error instanceof Error &&
        error.message === "refused",
      apply,
      onDrain,
    });

    const refused = queue.enqueue({ value: 1 });
    const behind = queue.enqueue({ value: 2 });

    await expect(refused).resolves.toBeNull();
    await expect(behind).resolves.toBeNull();

    expect(apply).not.toHaveBeenCalled();
    // The drain reads the stored record, which rolls the preview back to the server state.
    expect(onDrain).toHaveBeenCalledWith({
      skippedEvent: false,
      error: expect.any(Error),
    });
    expect(queue.busy).toBe(false);
  });

  it("stays busy until the drain has read the stored record", async () => {
    const write = deferred<{ value: number }>();
    const refresh = deferred<void>();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write: () => write.promise,
      apply: vi.fn(),
      onDrain: () => refresh.promise,
    });

    const result = queue.enqueue({ value: 1 });
    write.resolve({ value: 1 });
    await settle();

    expect(queue.busy).toBe(false);
    expect(queue.refreshing).toBe(true);

    refresh.resolve(undefined);
    await settle();

    expect(queue.refreshing).toBe(false);
    await expect(result).resolves.toEqual({ value: 1 });
  });

  it("rejects a write that only looks like a refusal", async () => {
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write: () => Promise.reject(new Error("refused")),
      isRefusal: (change) => change.value === 2,
      apply: vi.fn(),
      onDrain: vi.fn(),
    });

    await expect(queue.enqueue({ value: 1 })).rejects.toThrow("refused");
  });

  it("reports settled only after the read that follows a failed write", async () => {
    const refresh = deferred<void>();
    let queue!: PlayerWriteQueue<Change, { value: number }>;
    const refreshingWhenSettled: boolean[] = [];
    queue = new PlayerWriteQueue<Change, { value: number }>({
      write: () => Promise.reject(new Error("offline")),
      apply: vi.fn(),
      onDrain: () => refresh.promise,
      onSettled: () => refreshingWhenSettled.push(queue.refreshing),
    });

    await expect(queue.enqueue({ value: 1 })).rejects.toThrow("offline");
    await settle();

    expect(queue.refreshing).toBe(true);
    expect(refreshingWhenSettled).toEqual([]);

    refresh.resolve(undefined);
    await settle();

    expect(refreshingWhenSettled).toEqual([false]);
    expect(queue.refreshing).toBe(false);
  });

  it("reports settled after a write that needs no read", async () => {
    const onSettled = vi.fn();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write: () => Promise.resolve({ value: 1 }),
      apply: vi.fn(),
      onDrain: vi.fn(),
      onSettled,
    });

    await expect(queue.enqueue({ value: 1 })).resolves.toEqual({ value: 1 });

    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it("does not let an older drain read settle a newer one", async () => {
    const firstRefresh = deferred<void>();
    const secondRefresh = deferred<void>();
    let drainCount = 0;
    const onSettled = vi.fn();
    const queue = new PlayerWriteQueue<Change, { value: number }>({
      write: () => Promise.reject(new Error("offline")),
      apply: vi.fn(),
      onDrain: () => {
        drainCount++;
        return drainCount === 1 ? firstRefresh.promise : secondRefresh.promise;
      },
      onSettled,
    });

    await expect(queue.enqueue({ value: 1 })).rejects.toThrow("offline");
    await settle();
    expect(queue.refreshing).toBe(true);

    // A second write starts while the first read is still on the wire, and starts its own read after it fails.
    await expect(queue.enqueue({ value: 2 })).rejects.toThrow("offline");
    await settle();
    expect(drainCount).toBe(2);
    expect(queue.refreshing).toBe(true);

    firstRefresh.resolve(undefined);
    await settle();

    expect(queue.refreshing).toBe(true);
    expect(onSettled).not.toHaveBeenCalled();

    secondRefresh.resolve(undefined);
    await settle();

    expect(queue.refreshing).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });
});
