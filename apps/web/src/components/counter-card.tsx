import Link from "next/link";
import { circulatingSupply, sizeBadge } from "@counters/core/counter";
import { marketCap, pricePerKb } from "@counters/core/pool";
import type { CounterRow, MintingCounter, Offer, PooledCounter } from "@/lib/api";
import { fmtAsk, fmtBlocks, fmtCompact, fmtPct, fmtPerKb, fmtPrice, fmtSize, mimeTag, pctChange } from "@/lib/format";
import { CounterContent } from "@/components/counter-content";
import { LaunchpadTag } from "@/components/launchpad-tag";
import { Meter } from "@/components/meter";
import { mintProgress } from "@counters/core/fairminter";
import { big } from "@counters/core/numeric";
import { copy } from "@content/copy";
import { dispenserUrl } from "@/lib/constants";
import { DispenserBuy } from "@/components/dispenser-buy";

/**
 * The card. One shape across every home-page listing, because they are the
 * same object in different states — a counter on its way to having a pool,
 * with one, or on offer from its holder.
 *
 * The whole tile carries `holo-border`: every counter that reaches this
 * component has already passed the on-chain filter in the API's SQL, so the
 * badge marks a property that is true of all of them and cannot be applied to
 * the 98 pointer counters the index also holds.
 */

/**
 * A tile shows about fifteen lines of a text counter, so that is all it gets.
 * Handed whole, MEMENOME's 69 KB of on-chain JavaScript went into the home
 * page twice — once as the `<pre>`, once in the RSC payload — and made it
 * 537 KB. Telegram built no card for it while the 30 KB /docs, same tags and
 * same image, previewed fine.
 * The detail page is still the file in full.
 */
const CARD_BODY_CHARS = 2_000;

function cardBody(body: string | null): string | null {
  return body && body.length > CARD_BODY_CHARS ? `${body.slice(0, CARD_BODY_CHARS)}…` : body;
}

/** `+4` beside a number: the other counters on the same asset. */
export function MoreCounters({ count }: { count: number | null | undefined }) {
  if (!count || count < 2) return null;
  return (
    <span className="font-mono text-[10px] text-faint" title={`${count} counters on this asset`}>
      +{count - 1}
    </span>
  );
}

function Shell({
  counter,
  href = `/c/${counter.number}`,
  grow = false,
  children,
}: {
  counter: CounterRow;
  /** Where the tile leads: the counter, unless the card is about an offer on it. */
  href?: string;
  /** Fill the height given, so what sits under the tile lines up across a row. */
  grow?: boolean;
  children: React.ReactNode;
}) {
  const badge = sizeBadge(counter.size);

  return (
    <Link
      href={href}
      className={`holo-border hover-pop group flex flex-col overflow-hidden rounded-2xl${grow ? " flex-1" : ""}`}
    >
      <div className="counter-stage aspect-square border-b border-line2 bg-bg2">
        <CounterContent
          number={counter.number}
          asset={counter.asset}
          contentType={counter.content_type}
          size={counter.size}
          isPointerLike={counter.is_pointer_like === 1}
          stampMime={counter.stamp_mime}
          body={cardBody(counter.body)}
          delegate={counter.delegate}
        />
        <span className="absolute right-2 top-2 rounded-md border border-line bg-black/60 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-dim">
          {/* The badge labels the tile under it, so a stamp reads GIF rather
              than PLAIN. The counter's own `text/plain` is not hidden — the
              detail page still states what the witness actually holds. */}
          {mimeTag(counter.delegate?.content_type ?? counter.stamp_mime ?? counter.content_type)}
        </span>
        {badge && (
          <span className="absolute left-2 top-2 rounded-md border border-gold/40 bg-black/60 px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.08em] text-gold">
            {badge}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          {/* The asset's first number, which never changes, and how many
              more counters it carries; the weight is all of them, as the
              price per KB is. */}
          <span className="flex min-w-0 items-center gap-1.5">
            <Meter value={counter.first_number ?? counter.number} size={13} />
            <MoreCounters count={counter.counter_count} />
          </span>
          <span className="font-mono text-[10px] text-faint">{fmtSize(counter.asset_bytes || counter.size)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[13px] text-copper2">{counter.asset}</span>
          <LaunchpadTag counter={counter} />
        </div>
        {children}
      </div>
    </Link>
  );
}

/** A counter with a live XCP pool. */
export function PooledCard({ counter }: { counter: PooledCounter }) {
  const change = pctChange(counter.price, counter.price_24h_ago);
  // The XCP side of the pair — how much real liquidity is behind it. Both
  // sides are worth the same at the pool's own price, so this is half the
  // pool and the honest half to quote: it is the side you are paid in.
  const liquidity = counter.asset_b === "XCP" ? counter.reserve_b : counter.reserve_a;
  const circulating = circulatingSupply(counter.supply ?? 0, counter.burned);
  const mcap = marketCap(counter.price, circulating, counter.divisible !== 0);
  const perKb = pricePerKb(counter.price, circulating, counter.divisible !== 0, counter.asset_bytes ?? counter.size);

  return (
    <Shell counter={counter}>
      <div className="flex items-baseline justify-between gap-2 border-t border-line2 pt-2">
        <span className="font-mono text-[11px] text-dim">{fmtPrice(counter.price)} XCP</span>
        <span
          className={`font-mono text-[11px] ${
            change === null ? "text-faint" : change >= 0 ? "text-patina" : "text-bad"
          }`}
        >
          {/* No baseline yet reads as "—", not as 0% — a new pool has not been
              flat, it has no history. */}
          {fmtPct(change)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-faint">liquidity</span>
        <span className="font-mono text-[11px] text-ink">{fmtCompact(liquidity)} XCP</span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-faint">marketcap</span>
        {/* Back to raw so both rows go through the same formatter and line up
            in the same units; marketCap returns whole XCP. */}
        <span className="font-mono text-[11px] text-ink">
          {mcap === null ? "—" : `${fmtCompact(Math.round(mcap * 1e8))} XCP`}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-faint">{copy.home.perKb}</span>
        <span className="font-mono text-[11px] text-dim">{fmtPerKb(perKb, "XCP")}</span>
      </div>
    </Shell>
  );
}

/**
 * A launch in flight. The progress bar is the soft cap, which for a pool
 * fairminter is the whole public sale: reaching it *is* selling out, and
 * consensus opens the pool in the same block.
 */
export function MintingCard({ counter, tip }: { counter: MintingCounter; tip: number }) {
  const progress = mintProgress({
    earned_quantity: counter.earned_quantity,
    soft_cap: counter.soft_cap ?? 0,
  });
  const pending = counter.status === "pending";
  const blocks = pending
    ? (counter.start_block ?? 0) - tip
    : (counter.soft_cap_deadline_block ?? 0) - tip;

  return (
    <Shell counter={counter}>
      <div className="flex flex-col gap-1.5 border-t border-line2 pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-faint">
            {pending ? "opens in" : "minting"}
          </span>
          <span className="font-mono text-[11px] text-ink">
            {pending ? fmtBlocks(Math.max(0, blocks)) : `${(progress * 100).toFixed(1)}%`}
          </span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-line2">
          <div
            className="h-full rounded-full bg-copper transition-[width]"
            style={{ width: `${Math.min(100, progress * 100)}%` }}
          />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-faint">
            pool at close
          </span>
          <span className="font-mono text-[11px] text-patina">
            {fmtCompact(counter.pool_quantity)} + XCP
          </span>
        </div>
      </div>
    </Shell>
  );
}

/**
 * One open dispenser, on the counter it vends.
 *
 * One card per dispenser rather than per counter: RARE.PEPE has three open
 * at three prices, and those are three offers a buyer chooses between, not
 * one counter with a best price picked for them.
 *
 * The price carries its unit because it has to: a dispenser prices in BTC,
 * and every other card on the site quotes XCP. A bare number here under the
 * same visual treatment as a pool price would read as XCP and be wrong.
 *
 * `has_pool` is not hidden either. A counter with a pool appears under both
 * venues, which is the truth about it — two different offers on the same
 * counter — rather than a duplicate.
 */
/**
 * A dispenser. The tile leads to the dispenser's own page rather than the
 * counter's — the card is about this offer, and a reader who clicked a
 * price and a remaining count should land on that, not on a pool panel.
 * The buy under it buys here, in a dialog, without leaving the grid.
 */
export function DispenserCard({ offer }: { offer: Offer }) {
  // The column fills its grid cell and the tile takes the slack, so a card
  // with one more line ("also pooled") does not push its buy below the
  // others in the row.
  return (
    <div className="flex h-full flex-col gap-2">
    <Shell counter={offer} href={dispenserUrl(offer.offer_id)} grow>
      <div className="flex items-baseline justify-between gap-2 border-t border-line2 pt-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-faint">
          {copy.home.dispensers.price}
        </span>
        <span className="font-mono text-[11px] text-ink">
          {fmtAsk(offer.offer_price, offer.offer_asset)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-faint">
          {copy.home.dispensers.remaining}
        </span>
        <span className="font-mono text-[11px] text-dim">
          {fmtCompact(offer.offer_remaining, offer.divisible === 1)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-faint">{copy.home.perKb}</span>
        <span className="font-mono text-[11px] text-dim">
          {fmtPerKb(
            pricePerKb(offer.offer_price, circulatingSupply(offer.supply ?? 0, offer.burned), offer.divisible === 1, offer.asset_bytes ?? offer.size),
            offer.offer_asset,
          )}
        </span>
      </div>
      {offer.has_pool === 1 && (
        <span className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-patina">
          {copy.home.alsoPooled}
        </span>
      )}
    </Shell>
    <DispenserBuy offer={offer} />
    </div>
  );
}

/** Total XCP behind a set of pools, for a section header. */
export function totalDepth(pools: PooledCounter[]): bigint {
  return pools.reduce((sum, p) => sum + big(p.asset_b === "XCP" ? p.reserve_b : p.reserve_a), 0n);
}
