# Message rules

These rules are fixed. Code, tests and UI must all follow them.

## Body
- A message body is 1 to 140 characters after trimming.
- The stored body is the trimmed body.

## Priority
- Priority is exactly one of: `routine`, `urgent`, `emergency`.

## Status
- Status only moves forward: queued, sent, delivered, read, acknowledged.
- A status never goes backward and never repeats.

## Delivery
- Delivery is idempotent. Receiving the same message id twice gives one message, not two.

## Inbox order
- Emergency first, then urgent, then routine.
- Inside each group, newest first.
