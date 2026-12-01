import type { Status } from "../domain/types";

/**
 * Hand-written reference rules for message status (used by P7).
 * One status per message id. Any command that does not apply leaves the
 * status unchanged.
 */
export class ReferenceModel {
  private readonly statuses = new Map<string, Status>();

  /** A new id starts as queued. An existing id is left alone. */
  create(id: string): void {
    if (!this.statuses.has(id)) this.statuses.set(id, "queued");
  }

  /** queued -> sent. */
  send(id: string): void {
    if (this.statuses.get(id) === "queued") this.statuses.set(id, "sent");
  }

  /** sent -> delivered. A message that was already received stays as it is. */
  receive(id: string): void {
    if (this.statuses.get(id) === "sent") this.statuses.set(id, "delivered");
  }

  /** delivered -> read. */
  read(id: string): void {
    if (this.statuses.get(id) === "delivered") this.statuses.set(id, "read");
  }

  /** delivered or read -> acknowledged. */
  acknowledge(id: string): void {
    const s = this.statuses.get(id);
    if (s === "delivered" || s === "read") this.statuses.set(id, "acknowledged");
  }

  status(id: string): Status | undefined {
    return this.statuses.get(id);
  }

  ids(): string[] {
    return [...this.statuses.keys()];
  }
}
