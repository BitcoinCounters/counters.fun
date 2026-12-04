"use client";

/**
 * Wallet state, over whichever adapter the user picked.
 *
 * Deliberately thinner than the launchpad context this replaces. That one
 * carried a BIP-322 connection proof and verified it — a good design when
 * every wallet signs BIP-322, and unusable here: Horizon Wallet signs messages
 * with ECDSA/BIP-137 and explicitly refuses BIP-322
 * (`METHOD_NOT_SUPPORTED: "Horizon Wallet signs messages with ECDSA (BIP-137);
 * BIP322 is not supported"`). Requiring a proof would have meant supporting one
 * wallet and rejecting the other, so connection here is an address plus the
 * public key that backs it, and nothing is claimed about ownership that the
 * chain will not settle anyway.
 *
 * The chosen wallet is remembered so the site stays connected: across
 * navigation because this provider sits in the root layout and never
 * unmounts, across a reload or a new tab because the remembered wallet is
 * re-asked, silently, until it answers. It is a preference, not a credential —
 * every adapter re-asks its extension and simply reports nothing if the
 * origin was never approved.
 *
 * There is one place to connect, the button in the header. A form that needs
 * a wallet asks this context to open that chooser (`openChooser`) rather
 * than drawing its own.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  UserRejectedError,
  type WalletAccount,
  type WalletAdapter,
  type WalletId,
} from "@/lib/wallet/adapter";
import { horizonAdapter } from "@/lib/wallet/adapters/horizon";
import { xcpAdapter } from "@/lib/wallet/adapters/xcp";

export const ADAPTERS: WalletAdapter[] = [xcpAdapter, horizonAdapter];

const REMEMBERED = "counters.fun:wallet";

/** The wallet last connected, or null — including where storage is denied. */
function recall(): string | null {
  try {
    return localStorage.getItem(REMEMBERED);
  } catch {
    return null;
  }
}

interface WalletContextValue {
  /** The connected adapter, or null. */
  adapter: WalletAdapter | null;
  account: WalletAccount | null;
  address: string | null;
  publicKey: string | null;

  /** Every adapter, with whether its extension is present right now. */
  available: { adapter: WalletAdapter; installed: boolean }[];

  connecting: WalletId | null;
  error: string | null;

  /** A remembered wallet is still being asked for its account. Until this
   *  clears, "not connected" is not yet known and nothing should say so. */
  restoring: boolean;

  /** The header's wallet menu — the only connect surface on the site. */
  chooserOpen: boolean;
  openChooser: () => void;
  closeChooser: () => void;

  connect: (id: WalletId) => Promise<void>;
  disconnect: () => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [adapter, setAdapter] = useState<WalletAdapter | null>(null);
  const [account, setAccount] = useState<WalletAccount | null>(null);
  const [connecting, setConnecting] = useState<WalletId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  // True on the server and on first paint alike, so the two agree; the mount
  // effect below clears it at once for a visitor with nothing to restore.
  const [restoring, setRestoring] = useState(true);

  /**
   * Which extensions are actually present.
   *
   * Both inject at document_start but a single render is still a race — the
   * XCP provider announces itself with an event, and Horizon's
   * `window.btc_providers` entry can land after hydration. Rather than resolve
   * that per-wallet, the roster is re-read a few times over the first couple of
   * seconds and then left alone.
   */
  const [installed, setInstalled] = useState<Record<WalletId, boolean>>({
    xcp: false,
    horizon: false,
  });

  useEffect(() => {
    let cancelled = false;
    const scan = () => {
      if (cancelled) return;
      // Same object when the answer has not changed: this state is a
      // dependency, and five fresh objects over two seconds would re-run
      // everything that watches it five times for no news.
      setInstalled((prev) => {
        const next = { xcp: xcpAdapter.detect(), horizon: horizonAdapter.detect() };
        return prev.xcp === next.xcp && prev.horizon === next.horizon ? prev : next;
      });
    };
    scan();
    const timers = [100, 400, 1000, 2000].map((ms) => setTimeout(scan, ms));
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, []);

  // Set on mount, not merely initialised: React remounts a component in
  // development, and a ref that is only ever cleared stays cleared through the
  // second mount — which would discard every restore instead of the stale one.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** The address in hand, readable from a callback without re-creating it. */
  const current = useRef<string | null>(null);
  const asking = useRef(false);

  /**
   * Ask the remembered wallet for its account. Never prompts.
   *
   * Called more than once on purpose. An extension can be absent at
   * hydration and present a second later, or present and locked, or asleep
   * and slow to answer; one attempt at load, which is what this used to be,
   * left a connected visitor looking at "connect" whenever the wallet lost
   * that race, on every page they reloaded. So it is asked again as the
   * extensions are detected, when the tab is returned to (the usual moment a
   * wallet has just been unlocked), and when another tab connects.
   *
   * Already connected, the same question keeps the account current: a
   * different address in the wallet replaces the one shown. No answer does
   * not disconnect — a locked wallet is still the visitor's wallet.
   */
  const restore = useCallback(async (): Promise<boolean> => {
    if (asking.current) return current.current !== null;
    const remembered = recall();
    if (!remembered) return false;
    const found = ADAPTERS.find((a) => a.id === remembered);
    if (!found || !found.detect()) return current.current !== null;

    asking.current = true;
    try {
      const acct = await found.silentAccount();
      // Unmounted, or disconnected while the wallet was answering.
      if (!mounted.current || recall() !== remembered) return false;
      if (!acct) return current.current !== null;
      if (acct.address !== current.current) {
        current.current = acct.address;
        setAdapter(found);
        setAccount(acct);
      }
      return true;
    } catch {
      // A wallet that will not answer silently is simply not connected yet.
      return current.current !== null;
    } finally {
      asking.current = false;
    }
  }, []);

  // On load: try as the extensions arrive, on the same schedule the roster
  // above is read, and only call it "not connected" when the last try is in.
  useEffect(() => {
    if (!recall()) {
      setRestoring(false);
      return;
    }
    let cancelled = false;
    const delays = [0, 100, 400, 1000, 2000];
    let pending = delays.length;
    const timers = delays.map((ms) =>
      setTimeout(() => {
        void restore().then((ok) => {
          pending -= 1;
          if (!cancelled && (ok || pending === 0)) setRestoring(false);
        });
      }, ms),
    );
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [restore]);

  // Afterwards: when the tab is returned to, and when another tab connects
  // or disconnects — one visitor, one session, in every tab.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible") void restore();
    };
    const otherTab = (e: StorageEvent) => {
      if (e.key !== REMEMBERED) return;
      if (e.newValue) {
        void restore();
        return;
      }
      current.current = null;
      setAdapter(null);
      setAccount(null);
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("storage", otherTab);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("storage", otherTab);
    };
  }, [restore]);

  const connect = useCallback(async (id: WalletId) => {
    const found = ADAPTERS.find((a) => a.id === id);
    if (!found) return;

    setConnecting(id);
    setError(null);
    try {
      const acct = await found.connect();
      current.current = acct.address;
      setAdapter(found);
      setAccount(acct);
      setRestoring(false);
      setChooserOpen(false);
      try {
        localStorage.setItem(REMEMBERED, id);
      } catch {
        // A private window with storage disabled just will not reconnect.
      }
    } catch (cause) {
      // A cancellation is not an error worth shouting about.
      setError(cause instanceof UserRejectedError ? null : (cause as Error).message);
    } finally {
      setConnecting(null);
    }
  }, []);

  const disconnect = useCallback(async () => {
    // Forgotten first: a restore already in flight checks this before it
    // would put the account back.
    try {
      localStorage.removeItem(REMEMBERED);
    } catch {
      // Nothing to forget.
    }
    current.current = null;
    await adapter?.disconnect();
    setAdapter(null);
    setAccount(null);
    setError(null);
  }, [adapter]);

  const openChooser = useCallback(() => setChooserOpen(true), []);
  const closeChooser = useCallback(() => setChooserOpen(false), []);

  const value = useMemo<WalletContextValue>(
    () => ({
      adapter,
      account,
      address: account?.address ?? null,
      publicKey: account?.publicKey ?? null,
      available: ADAPTERS.map((a) => ({ adapter: a, installed: installed[a.id] })),
      connecting,
      error,
      restoring,
      chooserOpen,
      openChooser,
      closeChooser,
      connect,
      disconnect,
    }),
    [adapter, account, installed, connecting, error, restoring, chooserOpen, openChooser, closeChooser, connect, disconnect],
  );

  return <WalletContext value={value}>{children}</WalletContext>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used within WalletProvider");
  return ctx;
}
