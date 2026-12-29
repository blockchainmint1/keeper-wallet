/**
 * The two money buttons on the dashboard. Top up opens its dialog here; Cash
 * out goes to the Cash out page (src/routes/wallet.cash-out.tsx), where the
 * merchant can start a cash-out, finish one that still has coins in flight,
 * and see every earlier cash-out with its status from VectorPay.
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TopupDialog } from "@/components/wallet/TopupDialog";
import { bankTopupOnHost } from "@/lib/bridge/visibility";
import { useExchangeFeaturesAllowed } from "@/lib/native/capabilities";
import { hasUnfinishedCashout } from "@/lib/cashout/session";

export function CashoutActions() {
  const allowed = useExchangeFeaturesAllowed();
  const [topupOpen, setTopupOpen] = useState(false);
  // Decided after hydration so the server and browser render the same markup:
  // the Bridge bank-transfer section shows only where visibility.ts allows it,
  // and the Cash out button says "Continue" only when this device has a
  // cash-out with coins sent but the order not yet confirmed.
  const [bankTopup, setBankTopup] = useState(false);
  const [resume, setResume] = useState(false);
  useEffect(() => {
    setBankTopup(bankTopupOnHost(window.location.host));
    setResume(hasUnfinishedCashout());
  }, []);

  if (!allowed) return null;

  return (
    <section className="px-4 pt-4">
      <div className="grid grid-cols-2 gap-3">
        <Button variant="outline" size="lg" onClick={() => setTopupOpen(true)}>
          <ArrowDownToLine /> Top up
        </Button>
        <Button asChild size="lg">
          <Link to="/wallet/cash-out">
            <ArrowUpFromLine /> {resume ? "Continue cash-out" : "Cash out"}
          </Link>
        </Button>
      </div>
      <TopupDialog open={topupOpen} onOpenChange={setTopupOpen} bankTopup={bankTopup} />
    </section>
  );
}
