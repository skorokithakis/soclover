// The write queue is a plain class so that its ordering and merge rules can be tested without a browser. The room module supplies the PocketBase write, the local preview and the post-drain refresh.
export interface PlayerWriteQueueOptions<Change, Record> {
  write: (change: Change) => Promise<Record>;
  /** Applies the server's response only when no later change is waiting behind it. */
  apply: (record: Record) => void;
  onDrain: (result: { skippedEvent: boolean; error: unknown | null }) => void;
}

interface Waiter<Record> {
  resolve: (record: Record) => void;
  reject: (error: unknown) => void;
}

export function mergeChanges<Change extends object>(
  pending: Change | null,
  next: Change,
): Change {
  return pending === null ? { ...next } : { ...pending, ...next };
}

export class PlayerWriteQueue<Change extends object, Record> {
  private inFlight = false;
  private pendingChange: Change | null = null;
  private currentWaiters: Waiter<Record>[] = [];
  private pendingWaiters: Waiter<Record>[] = [];
  private skippedEvent = false;

  constructor(
    private readonly options: PlayerWriteQueueOptions<Change, Record>,
  ) {}

  get busy(): boolean {
    return this.inFlight || this.pendingChange !== null;
  }

  // A realtime event for this record arrived while the local view was ahead of the server.
  markEventSkipped(): void {
    this.skippedEvent = true;
  }

  enqueue(change: Change): Promise<Record> {
    if (this.inFlight) {
      this.pendingChange = mergeChanges(this.pendingChange, change);
      return new Promise<Record>((resolve, reject) => {
        this.pendingWaiters.push({ resolve, reject });
      });
    }

    this.inFlight = true;
    return new Promise<Record>((resolve, reject) => {
      this.currentWaiters = [{ resolve, reject }];
      void this.flush(change);
    });
  }

  private async flush(change: Change): Promise<void> {
    try {
      const record = await this.options.write(change);
      const pending = this.pendingChange;

      // A pending change is already visible locally and contains newer absolute values, so applying this intermediate server response would make the card jump back.
      if (pending === null) {
        this.options.apply(record);
      }

      const current = this.currentWaiters;
      this.currentWaiters = [];
      for (const waiter of current) {
        waiter.resolve(record);
      }

      if (pending !== null) {
        this.pendingChange = null;
        this.currentWaiters = this.pendingWaiters;
        this.pendingWaiters = [];
        void this.flush(pending);
        return;
      }

      this.inFlight = false;
      const skippedEvent = this.skippedEvent;
      this.skippedEvent = false;
      this.options.onDrain({ skippedEvent, error: null });
    } catch (error) {
      // A failed write cancels everything queued behind it, because the server state is now the only trustworthy base for the next attempt.
      const waiters = [...this.currentWaiters, ...this.pendingWaiters];
      this.currentWaiters = [];
      this.pendingWaiters = [];
      this.pendingChange = null;
      this.inFlight = false;
      this.skippedEvent = false;

      for (const waiter of waiters) {
        waiter.reject(error);
      }
      this.options.onDrain({ skippedEvent: false, error });
    }
  }
}
