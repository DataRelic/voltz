import type { BidPayments } from '../../shared/neso.ts'
import { money, netWindPayment } from '../format.ts'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'

export function BidAmounts({ bids }: { bids: BidPayments }) {
  return (
    <div className="bid-amounts">
      <div>
        <span>
          <ArrowUpRight size={16} /> To wind farms
        </span>
        <strong>{money(bids.received, 0)}</strong>
      </div>
      <div>
        <span>
          <ArrowDownLeft size={16} /> Paid back by farms
        </span>
        <strong>{money(bids.returned, 0)}</strong>
      </div>
      <div className="bid-net">{netWindPayment(bids)}</div>
    </div>
  )
}
