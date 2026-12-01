/**
 * Runs writes one at a time, in the order they were enqueued.
 * A failed write is swallowed so later writes still run.
 */
export class SaveQueue {
  private tail: Promise<void> = Promise.resolve();

  enqueue(write: () => Promise<void>): void {
    this.tail = this.tail.then(async () => {
      try {
        await write();
      } catch {
        // A failed write must not stop later writes.
      }
    });
  }

  /** Resolves when every write enqueued so far has finished. */
  flush(): Promise<void> {
    return this.tail;
  }
}
