import { describe, expect, it, vi } from "vitest";
import { mergeChanges, PlayerWriteQueue } from "./playerWrites";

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

describe("mergeChanges", () => {
  it("lets later absolute fields win without dropping earlier ones", () => {
    expect(mergeChanges(null, { value: 1 })).toEqual({ value: 1 });
    expect(mergeChanges({ value: 1, extra: "first" }, { value: 2 })).toEqual({
      value: 2,
      extra: "first",
    });
  });
});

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
});
