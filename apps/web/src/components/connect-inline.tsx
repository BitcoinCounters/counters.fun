"use client";

import { useWallet } from "@/lib/wallet/wallet-context";
import { copy } from "@content/copy";

/**
 * The connect step, where the action is.
 *
 * One button, and it opens the wallet menu in the header. There is one place
 * to connect on this site: this used to draw its own list of wallets inside
 * every form, so a page could show two connect surfaces at once and a
 * connection made in one read as a second login. The header is sticky, so
 * the menu this opens is on screen wherever the form is.
 *
 * The forms before that showed a *disabled* "connect a wallet first" button,
 * which states the problem and offers no way out of it. This one is the way
 * out, without being a second door.
 */
export function ConnectInline() {
  const { openChooser, connecting, restoring } = useWallet();
  const waiting = restoring || connecting !== null;

  return (
    <button
      onClick={openChooser}
      disabled={waiting}
      className="w-full rounded-xl border border-copper bg-copper-ghost px-5 py-3 font-mono text-xs uppercase tracking-[0.12em] text-copper2 transition-colors enabled:hover:bg-copper enabled:hover:text-bg disabled:cursor-wait disabled:border-line disabled:bg-transparent disabled:text-faint"
    >
      {restoring ? copy.wallet.restoring : connecting !== null ? copy.wallet.connecting : copy.wallet.chooseLabel}
    </button>
  );
}
