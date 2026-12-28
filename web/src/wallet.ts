import type { SolanaSignMessageFeature } from "@solana/wallet-standard-features";
import { getWallets } from "@wallet-standard/app";
import type { StandardConnectFeature } from "@wallet-standard/features";
import { useSyncExternalStore } from "react";

const registry = getWallets();
type AnyWallet = ReturnType<typeof registry.get>[number];
export type Wallet = AnyWallet & { features: StandardConnectFeature & SolanaSignMessageFeature };

const solana = (chains: readonly string[]) => chains.some((c) => c.startsWith("solana:"));
const usable = (w: AnyWallet): w is Wallet =>
  "standard:connect" in w.features && "solana:signMessage" in w.features && solana(w.chains);

let found = registry.get().filter(usable);
const subscribe = (changed: () => void) => {
  const update = () => { found = registry.get().filter(usable); changed(); };
  const offs = [registry.on("register", update), registry.on("unregister", update)];
  update();
  return () => offs.forEach((off) => off());
};

/** Solana wallets in this browser. They announce themselves, some of them late. */
export const useWallets = () => useSyncExternalStore(subscribe, () => found);

export async function connect(wallet: Wallet) {
  const { accounts } = await wallet.features["standard:connect"].connect();
  const account = accounts.find((a) => solana(a.chains));
  if (!account) throw new Error("no Solana account");
  return account;
}
export type Account = Awaited<ReturnType<typeof connect>>;

/** Signs a text, never a transaction, so it cannot move money. */
export async function sign(wallet: Wallet, account: Account, text: string): Promise<number[]> {
  const [out] = await wallet.features["solana:signMessage"].signMessage({ account, message: new TextEncoder().encode(text) });
  if (!out) throw new Error("no signature");
  return Array.from(out.signature);
}
