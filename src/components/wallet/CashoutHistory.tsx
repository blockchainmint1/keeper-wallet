/**
 * Every cash-out this device started, with where each one stands. The list is
 * the wallet's own record (src/lib/vectorpay.ts, per wallet in localStorage);
 * the status of each comes from VectorPay's signed pushes, read by reference.
 * Nothing here moves coins: it links to the order page and to VectorPay.
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Landmark, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useExchangeFeaturesAllowed } from "@/lib/native/capabilities";
import {
  listLocalVectorPayOrders,
  openVectorPayCheckout,
  removeLocalVectorPayOrder,
  type LocalVectorPayOrder,
} from "@/lib/vectorpay";
import { getCashoutOrderStatuses } from "@/lib/vectorpay.functions";
import {
  amountLine,
  isFinished,
  needsBank,
  payoutShown,
  sortCashouts,
  statusLine,
  type LiveCashoutStatus,
} from "@/lib/cashout/history";

const REFRESH_MS = 30_000;

export function CashoutHistory({ unfinishedReference }: { unfinishedReference?: string | null }) {
  const allowed = useExchangeFeaturesAllowed();
  // Read after mount: the list lives in this browser, so the server renders none.
  const [orders, setOrders] = useState<LocalVectorPayOrder[] | null>(null);
  useEffect(() => setOrders(listLocalVectorPayOrders()), []);
  // The row whose "Remove from this device" is waiting for a second tap.
  const [removing, setRemoving] = useState<string | null>(null);
  function remove(id: string) {
    removeLocalVectorPayOrder(id);
    setOrders((list) => (list ?? []).filter((o) => o.id !== id));
    setRemoving(null);
  }

  const fetchStatuses = useServerFn(getCashoutOrderStatuses);
  const references = (orders ?? []).map((o) => o.id).slice(0, 50);
  const live = useQuery({
    queryKey: ["cashout-order-statuses", references.join(",")],
    enabled: allowed && references.length > 0,
    queryFn: () => fetchStatuses({ data: { references } }),
    // Keep asking while any cash-out is still moving; stop once every one is settled.
    refetchInterval: (query) => {
      const data = query.state.data as Record<string, LiveCashoutStatus | undefined> | undefined;
      const open = (orders ?? []).some(
        (o) => o.status !== "registration_failed" && !isFinished(data?.[o.id]?.status),
      );
      return open ? REFRESH_MS : false;
    },
    retry: false,
  });
  const statuses: Record<string, LiveCashoutStatus | undefined> = live.data ?? {};
  const rows = sortCashouts(orders ?? [], statuses);

  return (
    <section aria-label="Your cash-outs" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Your cash-outs</h2>
          <p className="text-sm text-muted-foreground">Where each one stands, from VectorPay.</p>
        </div>
        {rows.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            aria-label="Refresh statuses"
            disabled={live.isFetching}
            onClick={() => void live.refetch()}
          >
            {live.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          </Button>
        )}
      </div>

      {orders === null && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </p>
      )}

      {orders !== null && rows.length === 0 && (
        <div className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">No cash-outs yet</p>
          <p className="mt-1">
            Your first one will show here with its status from VectorPay, usually paid to your bank
            in 1–3 business days.
          </p>
        </div>
      )}

      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((order) => {
            const st = statuses[order.id];
            const payout = payoutShown(order, st);
            const finished = order.status === "registration_failed" || isFinished(st?.status);
            const unfinished = !!unfinishedReference && order.id === unfinishedReference;
            const bank = needsBank(st?.status);
            return (
              <li
                key={order.id}
                data-testid="cashout-row"
                className="rounded-lg border border-border bg-card p-3 text-sm shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{amountLine(order)}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(order.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                      {" · "}
                      <span className="font-mono">{order.id}</span>
                    </p>
                  </div>
                  {payout !== null && (
                    <div className="shrink-0 text-right">
                      <p className="font-semibold">${payout.toFixed(2)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {st?.status && isFinished(st.status) && st.status.toLowerCase() === "paid"
                          ? "paid out"
                          : "to your bank"}
                      </p>
                    </div>
                  )}
                </div>
                <p
                  className={`mt-2 flex items-start gap-1.5 text-xs ${finished && !unfinished ? "text-muted-foreground" : "text-foreground"}`}
                >
                  <Landmark className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>
                    {unfinished
                      ? "Not finished — coins went out, the order still needs confirming. Continue above."
                      : statusLine(order, st)}
                    {st?.updatedAt && !unfinished && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {new Date(st.updatedAt).toLocaleString()}
                      </span>
                    )}
                  </span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link to="/wallet/order/$id" params={{ id: order.id }}>
                      Details
                    </Link>
                  </Button>
                  {order.checkoutUrl && !finished && (
                    <Button
                      size="sm"
                      variant={bank ? "default" : "ghost"}
                      onClick={() => void openVectorPayCheckout(order.checkoutUrl ?? "")}
                    >
                      {bank ? "Choose payout bank at VectorPay" : "Open at VectorPay"}{" "}
                      <ExternalLink />
                    </Button>
                  )}
                  {removing !== order.id && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-muted-foreground"
                      disabled={unfinished}
                      title={
                        unfinished
                          ? "Finish or abandon this cash-out first"
                          : "Remove from this device"
                      }
                      onClick={() => setRemoving(order.id)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                {removing === order.id && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-border/60 bg-muted/40 p-2 text-xs">
                    <span className="min-w-0 flex-1">
                      Remove from this device only? The order itself stays at VectorPay.
                    </span>
                    <Button size="sm" variant="destructive" onClick={() => remove(order.id)}>
                      Remove
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setRemoving(null)}>
                      Keep
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {orders !== null && (
        <p className="text-xs text-muted-foreground">
          This list is kept on this device. A cash-out started on another device shows on VectorPay,
          not here.
        </p>
      )}
    </section>
  );
}
