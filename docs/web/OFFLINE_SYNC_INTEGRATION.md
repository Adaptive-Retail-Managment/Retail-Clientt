# Offline synchronization — current state & integration boundary

## Current implementation (local demo sync — NOT real server sync)

`lib/offline/` persists the POS queue in its own IndexedDB database
(`arp-offline-pos`, store `transactions`, keyPath `clientTransactionId`).

### Lifecycle

```
enqueue (offline checkout)
  → pending → syncing → synced | rejected | conflict
                                    ↘ retryable → pending (next drain)
```

- `enqueue` dedupes on `clientTransactionId` — a repeated enqueue returns the
  existing record, payload preserved verbatim.
- `processPending(submitter)` marks `syncing`, calls the injected
  `SyncSubmitter`, then applies the outcome. Crash recovery
  (`recoverInterrupted`) returns orphaned `syncing` records to `pending`.
- `MAX_REVALIDATIONS = 1` (decision D-025) caps audited retries of
  rejected/conflict records via `retryTransaction`.

### Demo submitter (`DemoSalesService.syncSubmitter`)

Re-validates the payload against **current** catalog + authoritative inventory
stock, then commits through the same atomic `commitSale` path as online
checkout (sale + payment + stock deductions + movements in one transaction).

- Idempotent: an already-committed `clientTransactionId` reports `accepted`
  without duplicating anything.
- Permanent failures (`VALIDATION`/`NOT_FOUND`/`FORBIDDEN` — insufficient
  stock, archived product, insufficient tendered, permission) → `rejected`
  **and** a `ReconciliationException` is opened. The queue record is
  preserved; nothing is partially fulfilled.
- Transient failures (`CONFLICT` — e.g. register session still closed) →
  `retryable`, retried on the next `syncPending()`.
- Rejected transactions are never silently discarded; only authorized roles
  (Owner/Manager via `inventory.manage|physical`) can resolve exceptions:
  `written_off` (accept loss) or `stock_replenished` (audited restock of the
  shortfall, then `retryTransaction` re-queues the same idempotency key).

## Integration boundary for real server sync

`SyncSubmitter` (`lib/offline/types.ts`) is the seam:

```ts
interface SyncSubmitter {
  submit(tx: OfflineTransaction): Promise<SyncSubmission>;
}
// SyncSubmission = accepted{serverTransactionId} | rejected{reason}
//                | conflict{reason} | retryable{reason}
```

A future `ApiSyncSubmitter` maps `tx.payload` (`OfflineSalePayload`) onto the
server endpoint in `BACKEND_DEPENDENCIES.md` §2 and translates HTTP outcomes
to the `SyncSubmission` union. `DemoSalesService.syncPending()` currently
builds the demo submitter internally; when API mode lands it should accept an
injected submitter instead — **no page changes required** since pages call
`sales.syncPending()` / `sales.retryTransaction()`.

## Unresolved edge cases (documented, frontend-owned fixes applied where safe)

- **Multi-line replenishment** — FIXED: `stock_replenished` now restocks every
  payload line (previously only `lines[0]`). Exception summary still centers on
  the first failing line.
- **Disposal movement `qtyDelta: 0`** — FIXED: quarantine/release/dispose
  movements now carry `quarantinedBefore`/`quarantinedAfter` so the
  quarantined-counter delta is explicit even when onHand doesn't move.
- **Payload business/branch trust** — the queue record's businessId/branchId
  and payload are written together at enqueue after `assertBranchScope`;
  tampering requires local DB access (outside the demo trust boundary). The
  server MUST re-validate business/branch/cashier server-side.
- **`MAX_REVALIDATIONS = 1`** — deliberate cap (D-025); a second failure leaves
  the transaction rejected with a resolved exception — auditable, not data
  loss.
- **Register session at sync time** — a sale queued offline syncs only if a
  session is open for the payload's branch at sync time; otherwise it stays
  retryable until one opens (or is resolved manually).
