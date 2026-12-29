import { describe, expect, it } from "vitest";
import {
  amountLine,
  isFinished,
  needsBank,
  payoutShown,
  sortCashouts,
  statusLabel,
  statusLine,
} from "./history";
import type { LocalVectorPayOrder } from "@/lib/vectorpay";

const order = (o: Partial<LocalVectorPayOrder>): LocalVectorPayOrder => ({
  id: "BK-TEST-1",
  side: "sell",
  createdAt: 1_700_000_000_000,
  status: "ready",
  usd: 50,
  feeUsd: 0,
  settlementUsd: 50,
  assetAmount: 50,
  asset: "TSD",
  chain: "txc",
  checkoutUrl: null,
  detail: "",
  ...o,
});
const live = (
  status: string,
  extra: Partial<{ detail: string | null; payoutUsd: number | null }> = {},
) => ({
  status,
  detail: null,
  payoutUsd: null,
  updatedAt: "2026-12-29T00:00:00Z",
  ...extra,
});

describe("cash-out status words", () => {
  it("covers every status VectorPay pushes, and the older names", () => {
    const pushed = [
      "pending",
      "awaiting_deposit",
      "confirming",
      "review",
      "paying",
      "paid",
      "failed",
      "cancelled",
      "needs_bank",
    ];
    const older = ["created", "awaiting_bank", "verifying", "awaiting_funds", "funds_received"];
    for (const s of [...pushed, ...older]) {
      expect(statusLabel(s)).not.toMatch(/_/);
      expect(statusLabel(s)).not.toBe(s);
    }
    expect(statusLabel("PAID ")).toBe("Paid to your bank");
    expect(statusLabel("needs_bank")).toMatch(/payout bank/);
  });
  it("never hides an unknown code", () => {
    expect(statusLabel("ops_hold")).toBe("ops hold");
    expect(statusLabel(null)).toMatch(/Waiting for VectorPay/);
  });
  it("knows which cash-outs are over and which need a bank", () => {
    expect(["paid", "failed", "cancelled", "refunded"].every(isFinished)).toBe(true);
    expect(["pending", "paying", "review", "needs_bank", undefined].some(isFinished)).toBe(false);
    expect(needsBank("needs_bank")).toBe(true);
    expect(needsBank("awaiting_bank")).toBe(true);
    expect(needsBank("paying")).toBe(false);
  });
  it("prefers VectorPay's own detail, then its status, then what this device knows", () => {
    expect(statusLine(order({}), live("paying", { detail: " Payout sent: abc " }))).toBe(
      "Payout sent: abc",
    );
    expect(statusLine(order({}), live("paying", { detail: "" }))).toBe(
      "Payout on the way to your bank",
    );
    expect(statusLine(order({}), null)).toMatch(/Waiting for VectorPay/);
    expect(statusLine(order({ status: "registration_failed" }), null)).toMatch(/didn't accept/);
  });
});

describe("what a cash-out shows", () => {
  it("shows the verified payout once VectorPay has one, else the estimate, and nothing for a refused order", () => {
    expect(payoutShown(order({}), live("paid", { payoutUsd: 49.5 }))).toBe(49.5);
    expect(payoutShown(order({}), live("pending"))).toBe(50);
    expect(payoutShown(order({}), null)).toBe(50);
    expect(payoutShown(order({ status: "registration_failed" }), null)).toBeNull();
  });
  it("names the coin and network, or counts several transfers", () => {
    expect(amountLine(order({}))).toBe("$50.00 · TSD on TEXITcoin");
    expect(
      amountLine(
        order({
          usd: 12.5,
          asset: "USDC",
          chain: "base",
          transfers: [{ chain: "base", asset: "USDC", usd: 12.5 }],
        }),
      ),
    ).toBe("$12.50 · USDC on Base");
    const three = [
      { chain: "txc" as const, asset: "TSD" as const, usd: 70 },
      { chain: "eth" as const, asset: "USDT" as const, usd: 30 },
      { chain: "bsc" as const, asset: "USDC" as const, usd: 20 },
    ];
    expect(amountLine(order({ usd: 120, transfers: three }))).toBe("$120.00 from 3 transfers");
  });
  it("lists open cash-outs first, newest first, then the finished and refused ones", () => {
    const rows = [
      order({ id: "A", createdAt: 1 }),
      order({ id: "B", createdAt: 5 }),
      order({ id: "C", createdAt: 9 }),
      order({ id: "D", createdAt: 7, status: "registration_failed" }),
      order({ id: "E", createdAt: 3 }),
    ];
    const statuses = { A: live("paying"), B: live("paid"), C: live("cancelled") };
    expect(sortCashouts(rows, statuses).map((o) => o.id)).toEqual(["E", "A", "C", "D", "B"]);
  });
});
