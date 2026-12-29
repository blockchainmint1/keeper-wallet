import { scopedKey } from "@/lib/profiles";

export type CashoutAsset = "TSD" | "USDC" | "USDT";
export type CashoutChain = "txc" | "base" | "eth" | "bsc" | "tron";

/**
 * Whole-order limits. There is no increment — merchants round up whatever they hold.
 * The minimum is checked before any coin moves (Bobby, 2026-12-29: $10 for an ACH
 * payout); the confirmation after sending registers whatever actually went out, so a
 * line that failed on the way can never strand the rest under the minimum.
 */
export const ORDER_MIN_USD = 10;
export const ORDER_MAX_USD = 1000;
/** Lines (one per sending address) a single order may carry. */
export const ORDER_MAX_LINES = 50;
/**
 * BeeKeeper cash-outs carry no service fee — VectorPay prices every BeeKeeper
 * cash-out at 0%, NectarPay-linked or not. Network fees are separate.
 */
export const CASHOUT_FEE_BPS = 0;

export const CASHOUT_ASSETS = [
  { asset: "TSD", chain: "txc", label: "TSD on TEXITcoin" },
  { asset: "USDC", chain: "base", label: "USDC on Base" },
  { asset: "USDC", chain: "eth", label: "USDC on Ethereum" },
  { asset: "USDC", chain: "bsc", label: "USDC on BNB Chain" },
  { asset: "USDT", chain: "base", label: "USDT on Base" },
  { asset: "USDT", chain: "eth", label: "USDT on Ethereum" },
  { asset: "USDT", chain: "bsc", label: "USDT on BNB Chain" },
  { asset: "USDT", chain: "tron", label: "USDT on TRON" },
] as const;

export const CASHOUT_DISCLOSURES = [
  { id: "partner_of_record", text: "VectorPay fulfills this order and is the buyer of record. BeeKeeper only starts the order." },
  { id: "partner_kyc", text: "Identity verification and bank linking happen at VectorPay for required screening." },
  { id: "pricing", text: "Pricing is set when funds clear. The amount shown is an estimate." },
  { id: "settlement_window", text: "Bank settlement usually takes 1–3 business days." },
  { id: "irreversible", text: "Blockchain transactions are final and cannot be recalled." },
  { id: "self_custody", text: "BeeKeeper never holds your crypto or recovery phrase." },
  { id: "no_advice", text: "This is not investment advice. Crypto is not FDIC or SIPC insured." },
  { id: "terms", text: "I have read and accept the Terms of Service and Privacy Policy." },
] as const;

export function quoteCashout(usd: number, feeBps: number = CASHOUT_FEE_BPS) {
  const safeUsd = Number.isFinite(usd) && usd > 0 ? usd : 0;
  const feeUsd = Math.round(safeUsd * (feeBps / 10_000) * 100) / 100;
  return {
    usd: Math.round(safeUsd * 100) / 100,
    feeBps,
    feeUsd,
    settlementUsd: Math.max(0, Math.round((safeUsd - feeUsd) * 100) / 100),
    assetAmount: Math.round(safeUsd * 100) / 100,
  };
}

export interface LocalVectorPayOrder {
  id: string;
  side: "sell";
  createdAt: number;
  status: "ready" | "registration_failed";
  usd: number;
  feeUsd: number;
  settlementUsd: number;
  assetAmount: number;
  asset: CashoutAsset;
  chain: CashoutChain;
  checkoutUrl: string | null;
  detail: string;
  /** Every chain/asset the merchant actually sent for this order. */
  transfers?: Array<{ chain: CashoutChain; asset: CashoutAsset; usd: number }>;
}

const ORDER_STORE = "beekeeper.vectorpay.orders.v1";

function readOrders(): LocalVectorPayOrder[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(scopedKey(ORDER_STORE)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isLocalOrder) : [];
  } catch {
    return [];
  }
}

function isLocalOrder(value: unknown): value is LocalVectorPayOrder {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<LocalVectorPayOrder>;
  return typeof row.id === "string" && row.side === "sell" && typeof row.createdAt === "number";
}

export function saveLocalVectorPayOrder(order: LocalVectorPayOrder): void {
  if (typeof window === "undefined") return;
  const next = [order, ...readOrders().filter((row) => row.id !== order.id)].slice(0, 50);
  localStorage.setItem(scopedKey(ORDER_STORE), JSON.stringify(next));
}

/** Every cash-out this device started, newest first (the store keeps the last 50). */
export function listLocalVectorPayOrders(): LocalVectorPayOrder[] {
  return readOrders();
}

/** Forget one cash-out on this device only — the order itself stays at VectorPay. */
export function removeLocalVectorPayOrder(id: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(scopedKey(ORDER_STORE), JSON.stringify(readOrders().filter((o) => o.id !== id)));
}

export function getLocalVectorPayOrder(id: string): LocalVectorPayOrder | null {
  return readOrders().find((row) => row.id === id) ?? null;
}

export async function openVectorPayCheckout(value: string): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || !["vector-pay.com", "www.vector-pay.com"].includes(url.hostname.toLowerCase())) {
    return false;
  }
  try {
    const { isNative } = await import("@/lib/native/platform");
    if (isNative()) {
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url: url.toString() });
      return true;
    }
  } catch {
    return false;
  }
  window.location.assign(url.toString());
  return true;
}
