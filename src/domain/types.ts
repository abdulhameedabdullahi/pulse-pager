export type Priority = "routine" | "urgent" | "emergency";
export type Status = "queued" | "sent" | "delivered" | "read" | "acknowledged";

export interface HistoryEntry {
  readonly status: Status;
  readonly at: number;
}

export interface Message {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly body: string;
  readonly priority: Priority;
  /** Epoch milliseconds, supplied by the caller. */
  readonly createdAt: number;
  readonly status: Status;
  readonly history: readonly HistoryEntry[];
}

export type ErrorCode =
  | "EMPTY_BODY"
  | "BODY_TOO_LONG"
  | "BAD_PRIORITY"
  | "BAD_TRANSITION";

export type Result<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: ErrorCode };

export interface ReceiveResult {
  readonly inbox: readonly Message[];
  readonly duplicate: boolean;
}

export interface CreateMessageInput {
  readonly from: string;
  readonly to: string;
  readonly body: string;
  /** Validated by createMessage, so not narrowed to Priority. */
  readonly priority: string;
}

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T = never>(error: ErrorCode): Result<T> {
  return { ok: false, error };
}

/** Lower rank comes first. */
export const PRIORITY_RANK: Readonly<Record<Priority, number>> = {
  emergency: 0,
  urgent: 1,
  routine: 2,
};

export const STATUS_ORDER: readonly Status[] = [
  "queued",
  "sent",
  "delivered",
  "read",
  "acknowledged",
];
