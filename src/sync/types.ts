import type { Message, Status } from "../domain/types";

export interface State {
  readonly device: string;
  readonly online: boolean;
  readonly outbox: readonly Message[];
  readonly sent: readonly Message[];
  readonly inbox: readonly Message[];
  readonly attempts: Readonly<Record<string, number>>;
  readonly nextAt: Readonly<Record<string, number>>;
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

export type Event =
  | { readonly type: "SEND_REQUESTED"; readonly message: Message }
  | { readonly type: "WENT_ONLINE"; readonly now: number }
  | { readonly type: "WENT_OFFLINE" }
  | { readonly type: "TICK"; readonly now: number }
  | {
      readonly type: "SEND_RESULT";
      readonly id: string;
      readonly ok: boolean;
      readonly now: number;
    }
  | {
      readonly type: "ENVELOPE_RECEIVED";
      readonly envelope: Envelope;
      readonly now: number;
    }
  | { readonly type: "USER_READ"; readonly id: string; readonly now: number }
  | { readonly type: "USER_ACK"; readonly id: string; readonly now: number };

export type Effect =
  | { readonly kind: "transmit"; readonly envelope: Envelope }
  | { readonly kind: "persist" };

export interface StepResult {
  readonly state: State;
  readonly effects: readonly Effect[];
}
