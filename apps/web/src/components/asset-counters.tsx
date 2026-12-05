"use client";

import { useState } from "react";
import type { Delegate } from "@/lib/api";
import { CounterContent } from "@/components/counter-content";
import { countersExplorerUrl } from "@/lib/constants";
import { copy } from "@content/copy";

/** One counter on the asset, as much of it as drawing its file takes. */
export interface AssetCounter {
  number: number;
  content_type: string;
  size: number;
  stamp_mime: string | null;
  /** Only the counter the page opened on carries these. */
  body?: string | null;
  delegate?: Delegate | null;
}

/**
 * An asset's file, and every counter the asset carries.
 *
 * The stage opens on the latest counter — the one the asset shows — and each
 * number below puts that counter's own file on the stage instead. For an
 * asset built in parts that is the difference between the player and the
 * pieces it joins. The link under the numbers is the reference explorer's
 * record of whichever one is showing.
 *
 * Not a link around the stage: the counter may be a player or a program, and
 * a click on it belongs to it.
 */
export function AssetCounters({ asset, counters, initial }: { asset: string; counters: AssetCounter[]; initial: number }) {
  const [selected, setSelected] = useState(initial);
  const shown = counters.find((c) => c.number === selected) ?? counters[counters.length - 1]!;
  const t = copy.dispenser;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="holo-border block min-w-0 overflow-hidden rounded-2xl">
        <div className="counter-stage aspect-square">
          <CounterContent
            // Keyed so a frame is replaced, not navigated: the next file
            // starts clean rather than inside the last one's document.
            key={shown.number}
            number={shown.number}
            asset={asset}
            contentType={shown.content_type}
            size={shown.size}
            isPointerLike={false}
            stampMime={shown.stamp_mime}
            body={shown.body}
            delegate={shown.delegate}
            interactive
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-faint">{t.counters(counters.length)}</span>
        {counters.map((c) => (
          <button
            key={c.number}
            type="button"
            onClick={() => setSelected(c.number)}
            aria-pressed={c.number === shown.number}
            className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors hover:border-copper hover:text-ink ${
              c.number === shown.number ? "border-copper text-copper" : "border-line text-dim"
            }`}
          >
            #{c.number}
          </button>
        ))}
      </div>

      <a
        href={countersExplorerUrl(shown.number)}
        target="_blank"
        rel="noreferrer"
        className="font-mono text-[11px] text-copper underline-offset-2 hover:underline"
      >
        {countersExplorerUrl(shown.number).replace(/^https?:\/\//, "")}
      </a>
    </div>
  );
}
