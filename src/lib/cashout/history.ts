/**
 * The cash-out list on the Cash out page: customer words for each status, which
 * cash-outs still need attention, and the order they are shown in. Pure, tested.
 *
 * Statuses come from VectorPay's signed pushes (src/routes/api/public/
 * vectorpay-order-status.ts). Older names are kept so nothing already stored
 * shows as a raw code.
 */
import type { CashoutChain, LocalVectorPayOrder } from "@/lib/vectorpay";

export interface LiveCashoutStatus {
  status: string;
  detail: string | null;
  payoutUsd: number | null;
  updatedAt: string;
}

const FINISHED = new Set(["paid", "failed", "cancelled", "canceled", "refunded"]);
const NEEDS_BANK = new Set(["needs_bank", "awaiting_bank"]);

const LABELS: Record<string, string> = {
  pending: "Order received by VectorPay",
  created: "Order received by VectorPay",
  awaiting_deposit: "Waiting for your coins to arrive",
  awaiting_funds: "Waiting for your coins to arrive",
  confirming: "Coins arriving — confirming on the blockchain",
  funds_received: "Coins received",
  review: "Being checked by VectorPay before payout",
  needs_bank: "Choose your payout bank at VectorPay",
  awaiting_bank: "Choose your payout bank at VectorPay",
  verifying: "Identity check in progress",
  paying: "Payout on the way to your bank",
  paid: "Paid to your bank",
  failed: "Something went wrong",
  cancelled: "Cancelled",
  canceled: "Cancelled",
  refunded: "Refunded",
};

const norm = (status: string | null | undefined) => (status ?? "").trim().toLowerCase();

/** Words for a status code; an unknown code is shown as plain words, never hidden. */
export function statusLabel(status: string | null | undefined): string {
  const key = norm(status);
  if (!key) return "Waiting for VectorPay's first update";
  return LABELS[key] ?? key.replace(/_/g, " ");
}

export function isFinished(status: string | null | undefined): boolean {
  return FINISHED.has(norm(status));
}

export function needsBank(status: string | null | undefined): boolean {
  return NEEDS_BANK.has(norm(status));
}

/**
 * The one line under a cash-out: VectorPay's own detail when it sent one, else
 * the words for its status, else what this device knows (the order was or
 * wasn't accepted when it was created).
 */
export function statusLine(
  order: Pick<LocalVectorPayOrder, "status">,
  live: LiveCashoutStatus | null | undefined,
): string {
  if (live) return live.detail?.trim() || statusLabel(live.status);
  if (order.status === "registration_failed")
    return "VectorPay didn't accept this order. Nothing was sent.";
  return statusLabel(null);
}

/** Dollars the merchant can expect: VectorPay's verified payout once it exists, else the estimate at creation. */
export function payoutShown(
  order: Pick<LocalVectorPayOrder, "status" | "settlementUsd">,
  live: LiveCashoutStatus | null | undefined,
): number | null {
  if (order.status === "registration_failed") return null;
  if (live && typeof live.payoutUsd === "number" && Number.isFinite(live.payoutUsd))
    return live.payoutUsd;
  return Number.isFinite(order.settlementUsd) ? order.settlementUsd : null;
}

export function chainLabel(chain: CashoutChain | string): string {
  switch (chain) {
    case "txc":
      return "TEXITcoin";
    case "base":
      return "Base";
    case "eth":
      return "Ethereum";
    case "bsc":
      return "BNB Chain";
    case "tron":
      return "TRON";
    default:
      return String(chain).toUpperCase();
  }
}

/** "$50.00 · TSD on TEXITcoin", or "$120.00 from 3 transfers" when several went out. */
export function amountLine(
  order: Pick<LocalVectorPayOrder, "usd" | "asset" | "chain" | "transfers">,
): string {
  const usd = "$" + (Number.isFinite(order.usd) ? order.usd : 0).toFixed(2);
  const transfers = order.transfers ?? [];
  if (transfers.length > 1) return usd + " from " + transfers.length + " transfers";
  const first = transfers[0];
  const asset = first?.asset ?? order.asset;
  const chain = first?.chain ?? order.chain;
  return usd + " · " + asset + " on " + chainLabel(chain);
}

/**
 * Open cash-outs first (they may need the merchant), then finished ones; newest
 * first within each group. A cash-out VectorPay never accepted counts as finished.
 */
export function sortCashouts<T extends Pick<LocalVectorPayOrder, "id" | "createdAt" | "status">>(
  orders: readonly T[],
  live: Record<string, LiveCashoutStatus | undefined>,
): T[] {
  const done = (o: T) => o.status === "registration_failed" || isFinished(live[o.id]?.status);
  return [...orders].sort((a, b) => {
    const da = done(a) ? 1 : 0;
    const db = done(b) ? 1 : 0;
    if (da !== db) return da - db;
    return b.createdAt - a.createdAt;
  });
}
