import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { renderMode } from "@counters/core/counter";
import { getCounter, getPool, isDisplayable, type Listing } from "@/lib/api";
import { copy } from "@content/copy";
import { CounterContent } from "@/components/counter-content";
import { SwapPanel } from "@/components/swap-panel";
import { LaunchpadTag } from "@/components/launchpad-tag";
import { Meter } from "@/components/meter";
import { Fact, Facts, Figure, SectionHead } from "@/components/detail-bits";
import {
  fmtAsk,
  fmtCompact,
  fmtDate,
  fmtPct,
  fmtPerKb,
  fmtPrice,
  fmtQty,
  fmtSize,
  pctChange,
  shortMime,
  trunc,
} from "@/lib/format";
import {
  BURN_ADDRESS,
  XCP_POOL_FEE_BPS,
  SITE_URL,
  contentUrl,
  countersExplorerUrl,
  dispenserUrl,
  mempoolAddressUrl,
  mempoolBlockUrl,
  mempoolTxUrl,
  stampUrl,
  xcpAssetUrl,
} from "@/lib/constants";
import { big } from "@counters/core/numeric";
import { teleburnAddress } from "@/lib/teleburn";
import { circulatingSupply } from "@counters/core/counter";
import { pricePerKb } from "@counters/core/pool";

export const revalidate = 30;

/**
 * What a shared link to this counter looks like in a chat client.
 *
 * The picture is the counter's own bytes wherever they can be one. That is
 * the site's whole claim made visible in a place people actually look: the
 * image in the preview is served from `/content` or `/stamp`, which is to say
 * out of a Bitcoin block, not from a render farm that made a card about it.
 *
 * `renderMode` decides, rather than a second list of MIME types here. It
 * already knows which counters are a raster image and which are a program,
 * and its `image` and `stamp` modes are exactly the ones a crawler can
 * display — HTML, JavaScript, SVG and PDF counters have no still frame to
 * offer, so they fall back to the site card. SVG is in that group on purpose:
 * it renders as markup, and no crawler will take it as og:image.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const counter = await getCounter(id).catch(() => null);
  if (!counter) return {};

  const title = copy.site.counter.title(counter.number, counter.asset);
  const alt = copy.site.counter.imageAlt(counter.number, counter.asset);

  // A pointer 404s below, so it gets no card of its own.
  if (!isDisplayable(counter)) return {};

  const mode = renderMode({
    is_pointer_like: counter.is_pointer_like === 1,
    size: counter.size,
    content_type: counter.content_type,
    stamp_mime: counter.stamp_mime,
  });
  const image =
    mode === "stamp"
      ? stampUrl(counter.number)
      : mode === "image"
        ? contentUrl(counter.number)
        : "/og.png";
  const ownArt = image !== "/og.png";

  const description = counter.pool
    ? copy.site.counter.pooled(
        counter.asset,
        fmtPrice(counter.pool.price),
        fmtCompact(
          counter.pool.asset_b === "XCP" ? counter.pool.reserve_b : counter.pool.reserve_a,
        ),
        fmtSize(counter.size),
        shortMime(counter.content_type),
      )
    : copy.site.counter.unpooled(
        counter.asset,
        fmtSize(counter.size),
        shortMime(counter.content_type),
        counter.block.toLocaleString("en-US"),
      );

  return {
    title,
    description,
    // By number: /c/<asset> serves the same page, and the number is the
    // counter's name.
    alternates: { canonical: `/c/${counter.number}` },
    openGraph: {
      title,
      description,
      type: "article",
      url: `${SITE_URL}/c/${counter.number}`,
      siteName: copy.site.title,
      images: [{ url: image, alt: ownArt ? alt : copy.site.ogImageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: image, alt: ownArt ? alt : copy.site.ogImageAlt }],
    },
  };
}

export default async function CounterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const counter = await getCounter(id).catch(() => null);
  if (!counter) notFound();

  // A pointer's description is a URL, so there is nothing here to show and
  // nothing here to trade. It is a real counter and the reference explorer
  // has a page for it; this site is the market layer, and a market in
  // something it will not list is not a page worth serving.
  if (!isDisplayable(counter)) notFound();

  const pool = counter.pool ? await getPool(String(counter.number)).catch(() => null) : null;
  const change = pctChange(counter.pool?.price ?? null, counter.pool?.price_24h_ago ?? null);

  return (
    <>
      {/* minmax(0, …) on every column, including the single one below lg:
          a grid column's default minimum is its content's min-content width,
          and a counter's body can be one unbroken 60 KB line. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 py-10 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="holo-border min-w-0 overflow-hidden rounded-2xl">
          <div className="counter-stage aspect-square">
            <CounterContent
              number={counter.number}
              asset={counter.asset}
              contentType={counter.content_type}
              size={counter.size}
              isPointerLike={false}
              stampMime={counter.stamp_mime}
              body={counter.body}
              delegate={counter.delegate}
              interactive
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <div>
            <div className="mb-3 flex items-center gap-3">
              <Meter value={counter.number} size={22} />
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-faint">
                {counter.kind}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-3xl font-semibold text-copper2">{counter.asset}</h1>
              <LaunchpadTag counter={counter} size="md" />
            </div>
            <p className="mt-2 text-sm text-dim">
              {fmtSize(counter.size)} of {shortMime(counter.content_type)} in Bitcoin witness data,
              block {counter.block.toLocaleString("en-US")}.
            </p>
          </div>

          {pool ? (
            <PoolPanel
              pool={pool}
              change={change}
              asset={counter.asset}
              divisible={counter.divisible === 1}
              perKb={pricePerKb(pool.price, circulatingSupply(counter.supply ?? 0, counter.burned), counter.divisible === 1, counter.asset_bytes ?? counter.size)}
            />
          ) : (
            <NoPoolPanel asset={counter.asset} />
          )}

          {/* Under whichever pool panel applied, because it is the weaker
              offer of the two and a counter can have both. */}
          {counter.listings.length > 0 && (
            <OffersPanel
              listings={counter.listings}
              asset={counter.asset}
              divisible={counter.divisible === 1}
            />
          )}

          <Facts
            rows={[
              ["supply", fmtQty(counter.supply, counter.divisible === 1)],
              ["divisible", counter.divisible === 1 ? "yes" : "no"],
              ["locked", counter.locked === 1 ? "yes" : "no"],
              ["owner", trunc(counter.owner, 10, 8)],
              ...teleburnRows(counter),
            ]}
          />
        </div>
      </div>

      <Provenance counter={counter} />

      {counter.siblings.length > 1 && (
        <section className="mt-10">
          <SectionHead title="Reinscriptions" meta={`${counter.siblings.length} on this asset`} />
          <p className="mb-4 max-w-[62ch] text-sm text-dim">
            One asset can carry many counters. Each reinscription earns its own permanent number;
            the latest is the one the asset shows. Nothing is renumbered, ever.
          </p>
          <div className="flex flex-wrap gap-2">
            {counter.siblings.map((s) => (
              <Link
                key={s.number}
                href={`/c/${s.number}`}
                className={`rounded-xl border px-3 py-2 font-mono text-xs transition-colors ${
                  s.number === counter.number
                    ? "border-copper text-copper"
                    : "border-line text-dim hover:border-copper hover:text-ink"
                }`}
              >
                #{s.number} · {shortMime(s.content_type)} · {fmtSize(s.size)}
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/* -------------------------------------------------------------------- */

function PoolPanel({
  pool,
  change,
  asset,
  divisible,
  perKb,
}: {
  pool: NonNullable<Awaited<ReturnType<typeof getPool>>>;
  change: number | null;
  asset: string;
  divisible: boolean;
  /** What a kilobyte of the file is valued at, at this pool's price. */
  perKb: number | null;
}) {
  const depth = pool.asset_b === "XCP" ? pool.reserve_b : pool.reserve_a;
  const tokens = pool.asset_b === "XCP" ? pool.reserve_a : pool.reserve_b;

  const supply = big(pool.lp_supply);
  const locked = big(pool.lp_locked);
  const lockedPct = supply > 0n ? Number((locked * 10_000n) / supply) / 100 : 0;

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-faint">
          {pool.asset_a}/{pool.asset_b} pool
        </span>
        <span className="font-mono text-[11px] text-faint">{XCP_POOL_FEE_BPS} bps</span>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Figure label="price" value={`${fmtPrice(pool.price)} XCP`} />
        <Figure
          label="24h"
          value={fmtPct(change)}
          tone={change === null ? "faint" : change >= 0 ? "good" : "bad"}
        />
        <Figure label="depth" value={`${fmtCompact(depth)} XCP`} />
        <Figure label="per KB" value={fmtPerKb(perKb, "XCP")} tone={perKb === null ? "faint" : "ink"} />
        {/* The token side in the token's own units — an indivisible counter's
            raw reserve IS its unit count. */}
        <Figure label="reserve" value={fmtCompact(tokens, divisible)} />
      </div>

      {/*
        "Liquidity locked" is a claim every launchpad makes. This one is
        checkable: the LP token is an ordinary Counterparty asset, and the
        share of its supply sitting at the unspendable address is the whole
        proof. Showing the number rather than a padlock is the difference
        between a guarantee and a logo.
      */}
      <div className="mt-5 border-t border-line2 pt-4">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">
            liquidity locked
          </span>
          <span
            className={`font-mono text-xs ${pool.fully_locked ? "text-patina" : "text-gold"}`}
          >
            {lockedPct.toFixed(1)}%
          </span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-line2">
          <div
            className={`h-full rounded-full ${pool.fully_locked ? "bg-patina" : "bg-gold"}`}
            style={{ width: `${Math.min(100, lockedPct)}%` }}
          />
        </div>
        <p className="mt-2 font-mono text-[10px] leading-relaxed text-faint">
          {fmtCompact(locked)} of {fmtCompact(supply)} {pool.lp_asset} at {trunc(BURN_ADDRESS, 14, 6)}
          {pool.fully_locked
            ? " — every LP token is unspendable."
            : " — the remainder can be withdrawn by whoever holds it."}
        </p>
      </div>

      <SwapPanel asset={asset} divisible={divisible} />

      <div className="mt-5 flex gap-2">
        <Link
          href={`/pool/create?asset=${encodeURIComponent(asset)}`}
          className="flex-1 rounded-xl border border-copper bg-copper-ghost px-4 py-2.5 text-center font-mono text-xs uppercase tracking-[0.1em] text-copper2 transition-colors hover:bg-copper hover:text-bg"
        >
          add liquidity
        </Link>
      </div>
    </div>
  );
}

function NoPoolPanel({ asset }: { asset: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card/40 p-5">
      <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.16em] text-faint">no pool</p>
      <p className="mb-4 max-w-[52ch] text-sm text-dim">
        Nobody has opened an XCP pool for this counter. The first deposit sets the price — there is
        no ratio to match until one exists.
      </p>
      <Link
        href={`/pool/create?asset=${encodeURIComponent(asset)}`}
        className="inline-block rounded-xl border border-copper bg-copper-ghost px-4 py-2.5 font-mono text-xs uppercase tracking-[0.1em] text-copper2 transition-colors hover:bg-copper hover:text-bg"
      >
        create the pool
      </Link>
    </div>
  );
}

/** How many offers the panel lists before it says how many more there are. */
const OFFERS_SHOWN = 12;

/**
 * Open orders and dispensers on this counter.
 *
 * Every price here carries its own unit. A dispenser is denominated in BTC, an
 * order in whatever its maker picked, and the pool panel above is in XCP —
 * three units on one screen, none of them converted into the others, because
 * the rate that would do it is not on this chain.
 */
function OffersPanel({
  listings,
  asset,
  divisible,
}: {
  listings: Listing[];
  asset: string;
  divisible: boolean;
}) {
  // Asks come first and cheapest first, so the cut keeps what a buyer came
  // for. RARE.PEPE is wanted by 268 open orders; all of them here would be a
  // panel four screens tall above the facts it sits on.
  const shown = listings.slice(0, OFFERS_SHOWN);

  return (
    <div className="rounded-2xl border border-line bg-card p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-faint">
          {copy.counter.offers.label}
        </span>
        <span className="font-mono text-[11px] text-faint">
          {copy.counter.offers.meta(listings.length)}
        </span>
      </div>

      <div className="flex flex-col">
        {shown.map((listing) => {
          const row = "flex items-baseline justify-between gap-3 border-b border-line2 py-2 last:border-b-0";
          const cells = (
            <>
              <span className="font-mono text-[10px] uppercase tracking-wider text-faint">
                {listing.kind === "dispenser"
                  ? copy.counter.offers.dispenser
                  : listing.side === "ask"
                    ? copy.counter.offers.ask
                    : copy.counter.offers.bid}
              </span>
              <span className="flex items-baseline gap-3">
                <span className="font-mono text-[11px] text-dim">
                  {fmtCompact(listing.remaining, divisible)}
                </span>
                <span className="font-mono text-[12px] text-ink">
                  {fmtAsk(listing.price, listing.price_asset)}
                </span>
                {listing.kind === "dispenser" && (
                  <span className="font-mono text-[10px] uppercase tracking-wider text-copper">
                    {copy.counter.offers.buy} →
                  </span>
                )}
              </span>
            </>
          );
          // A dispenser has a page of its own, with the buy on it; an order
          // is taken elsewhere, so its row stays a row.
          return listing.kind === "dispenser" ? (
            <Link key={listing.id} href={dispenserUrl(listing.id)} className={`${row} -mx-2 rounded-md px-2 transition-colors hover:bg-card-hover`}>
              {cells}
            </Link>
          ) : (
            <div key={listing.id} className={row}>
              {cells}
            </div>
          );
        })}
      </div>

      {listings.length > shown.length && (
        <p className="mt-2 font-mono text-[11px] text-faint">
          {copy.counter.offers.more(listings.length - shown.length)}
        </p>
      )}

      <p className="mt-3 max-w-[52ch] text-xs text-faint">{copy.counter.offers.note}</p>
      <a
        href={xcpAssetUrl(asset)}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-block font-mono text-[11px] text-copper underline-offset-2 hover:underline"
      >
        {copy.counter.offers.venue} →
      </a>
    </div>
  );
}

/**
 * What makes a counter a counter. None of this is metadata about the file —
 * it is the file's position in Bitcoin, which is the whole claim the protocol
 * makes.
 */
type Displayable = Extract<Awaited<ReturnType<typeof getCounter>>, { displayable: true }>;

/**
 * The counters protocol's teleburn address for this counter's asset (build
 * reference v3 §10.3): derived from the asset name right here, so it is on
 * every page, with the reference indexer's copy as a check. Null only for a
 * name that is not a canonical Counterparty asset, which no counter has.
 */
function teleburnAddressOf(counter: Displayable): string | null {
  return teleburnAddress(counter.asset) ?? counter.teleburn_address ?? null;
}

const yn = (v: number | null | undefined) => (v == null ? "unknown" : v === 1 ? "yes" : "no");

/**
 * The burn verdict, when the index has one. `teleburned` is ownership and
 * every unit at the address plus the supply lock; anything short of that
 * is shown as the parts, never collapsed to a "no".
 */
function teleburnRows(counter: Displayable): [string, string][] {
  if (counter.teleburned == null && counter.teleburn_owner == null) return [];
  if (counter.teleburned === 1) return [["teleburned", "yes"]];
  return [
    [
      "teleburned",
      `no · owner ${yn(counter.teleburn_owner)} · supply ${yn(counter.teleburn_supply)} · locked ${yn(counter.locked)}`,
    ],
  ];
}

function Provenance({ counter }: { counter: Displayable }) {
  const teleburn = teleburnAddressOf(counter);
  return (
    <section className="mt-10">
      <SectionHead title="Provenance" meta="verifiable against the chain" />
      <div className="grid gap-x-8 gap-y-0 rounded-2xl border border-line bg-card p-5 sm:grid-cols-2">
        <Fact label="counter number" value={String(counter.number)} />
        <Fact label="content sha256" value={counter.sha256 ?? "—"} mono />
        <Fact
          label="reveal tx"
          value={trunc(counter.txid, 12, 10)}
          href={mempoolTxUrl(counter.txid)}
        />
        <Fact
          label="block"
          value={counter.block.toLocaleString("en-US")}
          href={mempoolBlockUrl(counter.block)}
        />
        <Fact label="position in block" value={String(counter.tx_index)} />
        <Fact label="inscribed" value={fmtDate(counter.block_time)} />
        <Fact label="reveal size" value={counter.tx_size ? fmtSize(counter.tx_size) : "—"} />
        <Fact
          label="miner fee"
          value={counter.fee ? `${counter.fee.toLocaleString("en-US")} sat` : "—"}
        />
        {/* The rolling hash chains every counter to every counter before it:
            change one and every number after it stops verifying. */}
        <Fact label="rolling hash" value={counter.rolling_hash ?? "—"} mono />
        <Fact
          label="protocol record"
          value={`counters.gallery/c/${counter.number}`}
          href={countersExplorerUrl(counter.number)}
        />
        {/* The asset's one unspendable address: anything sent here is burned
            into it. Derived from the asset name, so it needs no index. */}
        {teleburn && (
          <Fact label="teleburn address" value={teleburn} href={mempoolAddressUrl(teleburn)} mono />
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------- */
