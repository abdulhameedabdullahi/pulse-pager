// Minimal type definitions needed by the relay API layer.
// These mirror src/domain/types.ts and src/sync/types.ts but are kept here
// so api/_lib has zero imports from src/, letting it resolve in plain Node ESM.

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
  readonly createdAt: number;
  readonly status: Status;
  readonly history: readonly HistoryEntry[];
}

export type Envelope =
  | { readonly kind: "MESSAGE"; readonly message: Message }
  | {
      readonly kind: "STATUS";
      readonly id: string;
      readonly status: Status;
      readonly at: number;
    }
  | { readonly kind: "HELLO"; readonly device: string };

export const STATUS_ORDER: readonly Status[] = [
  "queued",
  "sent",
  "delivered",
  "read",
  "acknowledged",
];
