import { useEffect, useRef, useState } from "react";
import { ApiError, api, type Challenge } from "./api";
import { Icon } from "./ui";
import { type Account, connect, sign, useWallets, type Wallet } from "./wallet";

type Connected = { wallet: Wallet; account: Account; challenge: Challenge; signature: number[] | null };

export function SignIn({ onClose, onJoined }: { onClose: () => void; onJoined: (token: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const wallets = useWallets();
  const [connected, setConnected] = useState<Connected | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** What the wallet is being asked to do. */
  const [waiting, setWaiting] = useState<string | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const attempt = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.status === 410) setConnected(null);
      setError(e instanceof ApiError ? e.message : "The wallet didn't sign. Nothing happened. Try again.");
    }
    setWaiting(null);
  };

  const enter = async (c: Connected, as?: string) => {
    let { signature } = c;
    if (!signature) {
      setWaiting(`Approve the message in ${c.wallet.name}`);
      signature = await sign(c.wallet, c.account, c.challenge.message);
      setConnected({ ...c, signature });
    }
    // A closed dialog means the player changed their mind.
    if (!dialog.current?.open) return;
    onJoined((await api.login({ wallet: c.account.address, nonce: c.challenge.nonce, signature, name: as })).token);
  };

  const pick = (wallet: Wallet) =>
    attempt(async () => {
      setWaiting(`Open ${wallet.name} to connect`);
      const account = await connect(wallet);
      const next = { wallet, account, challenge: await api.challenge(account.address), signature: null };
      if (next.challenge.new) setConnected(next);
      else await enter(next);
    });

  return (
    <dialog ref={dialog} className="sign-in" onClose={onClose} aria-labelledby="sign-in-title">
      <button type="button" className="close" aria-label="Close" onClick={onClose}><Icon name="betray" /></button>
      {connected?.challenge.new ? (
        <form onSubmit={(e) => { e.preventDefault(); void attempt(() => enter(connected, name.trim().normalize("NFC"))); }}>
          <h2 id="sign-in-title">Pick a name</h2>
          <p>Your record is public under this name, and the name stays with your wallet. Other players never see your address.</p>
          <label htmlFor="name">Name</label>
          <input
            id="name" value={name} onChange={(e) => { setName(e.target.value); setError(null); }} autoFocus required
            autoComplete="off" spellCheck={false} aria-describedby={error ? "sign-in-error" : undefined}
          />
          <button className="btn main big" disabled={waiting !== null || !name.trim()}>Sign in with {connected.wallet.name}</button>
        </form>
      ) : (
        <div className="connect">
          <h2 id="sign-in-title">Connect a wallet</h2>
          <p>You sign a message to prove the wallet is yours. It moves no money and costs nothing.</p>
          {wallets.map((w) => (
            <button key={w.name} className="btn big wallet-choice" disabled={waiting !== null} onClick={() => void pick(w)}>
              <img src={w.icon} alt="" /> {w.name}
            </button>
          ))}
          {wallets.length === 0 && <NoWallet />}
          <p className="muted">JUDAS never asks for a private key or a recovery phrase.</p>
        </div>
      )}
      {waiting && <p className="waiting" role="status">{waiting}</p>}
      {error && <p id="sign-in-error" className="bad" role="alert">{error}</p>}
    </dialog>
  );
}

function NoWallet() {
  const phone = matchMedia("(pointer: coarse)").matches;
  const here = encodeURIComponent(location.href);
  return phone ? (
    <>
      <p>Phone browsers can't reach your wallet. Open this page inside the wallet app.</p>
      <a className="btn main big" href={`https://phantom.app/ul/browse/${here}?ref=${encodeURIComponent(location.origin)}`}>Open in Phantom</a>
    </>
  ) : (
    <>
      <p>No Solana wallet found in this browser. Install one, then reload this page.</p>
      <a className="btn main big" href="https://phantom.com/download" target="_blank" rel="noreferrer">Get Phantom</a>
    </>
  );
}
