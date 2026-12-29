/**
 * Cash out: one page for the whole thing.
 *
 *   Start a cash-out        the one-tap / step-by-step flow (CashoutFlow), inline
 *   Pick up where you left  the same card, when coins went out for an order that
 *   off                     isn't confirmed yet — the flow restores the saved session
 *   Your cash-outs          every cash-out this device started, with VectorPay's status
 *
 * The dashboard's Cash out button lands here; ?start=1 opens the flow at once.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { CashoutFlow } from "@/components/wallet/CashoutFlow";
import { CashoutHistory } from "@/components/wallet/CashoutHistory";
import { ExchangeUnavailable } from "@/components/wallet/ExchangeUnavailable";
import { useExchangeFeaturesAllowed } from "@/lib/native/capabilities";
import { useWallet } from "@/lib/txc/wallet-context";
import { scanAccount } from "@/lib/txc/scan";
import { rootFingerprintHex } from "@/lib/txc/fingerprint";
import { readCashoutSession } from "@/lib/cashout/session";

const searchSchema = z.object({ start: z.string().optional() });

export const Route = createFileRoute("/wallet/cash-out")({
  head: () => ({
    meta: [
      { title: "Cash out — BeeKeeper Wallet" },
      {
        name: "description",
        content:
          "Turn USDC, USDT and TSD into dollars in your bank account, and see where every cash-out stands.",
      },
      { property: "og:title", content: "Cash out — BeeKeeper Wallet" },
      {
        property: "og:description",
        content: "Start a cash-out, finish one you left off, and follow each one to your bank.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (raw) => searchSchema.parse(raw),
  component: CashoutPage,
});

function CashoutPage() {
  const allowed = useExchangeFeaturesAllowed();
  const { start } = Route.useSearch();
  const { root, unlocked } = useWallet();

  // Same scan and key as the wallet shell and dashboard, so the cached result is reused.
  const account = useQuery({
    queryKey: ["account", unlocked?.kind, root ? rootFingerprintHex(root) : null],
    enabled: !!root && !!unlocked,
    queryFn: () => scanAccount(root!, unlocked!.kind),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  // Cash out needs each address with the path of its key: a TSD line is
  // signed by, and sent from, the one address that holds it.
  const txcSources = useMemo(
    () =>
      [...(account.data?.external ?? []), ...(account.data?.internal ?? [])].map((a) => ({
        address: a.address,
        path: a.path,
      })),
    [account.data],
  );

  // The order whose coins went out but isn't confirmed yet, if any, so the list can mark it.
  const [unfinished, setUnfinished] = useState<string | null>(null);
  useEffect(() => {
    const saved = readCashoutSession<{
      reference?: unknown;
      status?: Record<string, { state?: unknown } | undefined>;
    }>();
    const anySent = !!saved && Object.values(saved.status ?? {}).some((st) => st?.state === "sent");
    setUnfinished(anySent && typeof saved?.reference === "string" ? saved.reference : null);
  }, []);

  if (!allowed) return <ExchangeUnavailable title="Cash out" />;

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6">
      <Link
        to="/dashboard"
        className="mb-5 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Dashboard
      </Link>
      <h1 className="text-2xl font-semibold">Cash out</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Start a cash-out, pick up one you didn't finish, and see where each one stands on its way to
        your bank.
      </p>
      <div className="mt-6 space-y-6">
        <CashoutFlow
          txcSources={txcSources}
          autoStart={start === "1"}
          onSessionCleared={() => setUnfinished(null)}
          {...(account.data
            ? { txcUtxos: account.data.utxos, txcReceiveAddress: account.data.nextReceiveAddress }
            : {})}
        />
        <CashoutHistory unfinishedReference={unfinished} />
      </div>
    </main>
  );
}
