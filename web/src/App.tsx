import { useEffect, useState } from "react";
import { ApiError, api, getToken, setToken, whenSignedOut } from "./api";
import { syncClock, usePath, usePoll } from "./hooks";
import { How } from "./How";
import { LobbyPage } from "./LobbyPage";
import { amount, isAddress } from "./logic";
import { SignIn } from "./SignIn";
import { TablePage } from "./TablePage";
import { Icon, Link, Offline, Avatar, type Shell } from "./ui";

type Action = () => Promise<void>;

export function App() {
  const path = usePath();
  const [token, showToken] = useState(getToken);
  /** Open sign-in dialog, with what to do once signed in. */
  const [signIn, setSignIn] = useState<{ then: Action | null } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tableId = /^\/t\/([\w-]+)\/?$/.exec(path)?.[1];
  const me = usePoll(token, api.me, 5000);
  // Away from the lobby only the settings and the coin panel need it, so ask rarely.
  const lobby = usePoll("lobby", (signal) => api.lobby(signal).then(syncClock), path === "/" ? 2000 : 20_000);

  useEffect(() => {
    whenSignedOut(() => {
      showToken(null);
      setSignIn((open) => open ?? { then: null });
    });
  }, []);
  useEffect(() => setProblem(null), [path]);

  const run = async (action: Action) => {
    if (!getToken()) return setSignIn({ then: action });
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setSignIn({ then: action });
      else setProblem(e instanceof ApiError ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const joined = (next: string, then: Action | null) => {
    setToken(next);
    showToken(next);
    setSignIn(null);
    if (then) void run(then);
  };

  const signOut = async () => {
    await api.logout().catch(() => {}); // The next sign-in ends this session anyway.
    setToken(null);
    showToken(null);
  };

  const shell: Shell = { lobby: lobby.data, me: me.data, busy, run: (a) => void run(a), refreshMe: me.refresh };
  const player = me.data;
  const stake = lobby.data?.config.stake;
  const mint = lobby.data?.config.mint ?? null;
  const broke = player && stake !== undefined && !player.table && player.balance < stake;

  return (
    <>
      <header className="nav">
        <Link to="/" className="logo">
          <svg viewBox="0 0 22 28" aria-hidden="true">
            <path d="M5 2h12a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z" fill="var(--text)" />
            <path d="M20 5v18a3 3 0 0 1-3 3H5a3 3 0 0 1-2.700-1.700L19.500 3.300c.3.500.5 1.100.5 1.700Z" fill="var(--red)" />
          </svg>
          <span>JUDAS</span>
        </Link>
        <nav aria-label="Main">
          <Link to="/" className={path === "/" ? "here" : ""}>Tables</Link>
          <Link to="/how" className={path === "/how" ? "here" : ""}>How it works</Link>
          {isAddress(mint) && <a className="buy" href={`https://pump.fun/coin/${mint}`} target="_blank" rel="noreferrer">Buy $JUDAS</a>}
        </nav>
        <div className="nav-right">
          {broke && (
            <button className="btn main" disabled={busy} onClick={() => run(async () => me.set(await api.refill()))}>
              Refill
            </button>
          )}
          {player ? (
            <details className="account" key={path}>
              <summary className="wallet" aria-label={`${player.name}, ${amount(player.balance)} play $JUDAS. Account menu`}>
                <Avatar player={player} />
                <span className="wallet-name">{player.name}</span>
                <b className="num">{amount(player.balance)}</b>
              </summary>
              <div className="panel account-menu">
                <b>{player.name}</b>
                {player.wallet && <span className="muted">Wallet {player.wallet.slice(0, 4)}…{player.wallet.slice(-4)}</span>}
                <button className="btn" onClick={() => void signOut()}>Disconnect</button>
              </div>
            </details>
          ) : (
            !token && <button className="btn main" onClick={() => setSignIn({ then: null })}>Connect wallet</button>
          )}
        </div>
      </header>

      {player?.final_table && player.final_table !== tableId && (
        <Link to={`/t/${player.final_table}`} className="banner final">
          You are in tonight's final. Vote now.
        </Link>
      )}
      {player?.table && player.table !== tableId && (
        <Link to={`/t/${player.table}`} className="banner">Back to your table</Link>
      )}

      {tableId ? (
        <TablePage key={tableId} id={tableId} shell={shell} />
      ) : path === "/how" ? (
        <How lobby={lobby.data} />
      ) : path === "/" ? (
        <LobbyPage shell={shell} failed={lobby.error !== null} />
      ) : (
        <main className="lost">
          <h1>There is nothing at this address</h1>
          <Link to="/" className="btn main">See live tables</Link>
        </main>
      )}

      <footer>
        Free play $JUDAS. No real money on the tables. <Link to="/how">Rules and where money goes</Link>
      </footer>

      {!tableId && lobby.error?.offline && <Offline />}
      {problem && (
        <div className="problem" role="alert">
          {problem}
          <button aria-label="Dismiss" onClick={() => setProblem(null)}><Icon name="betray" /></button>
        </div>
      )}
      {signIn && <SignIn onClose={() => setSignIn(null)} onJoined={(t) => joined(t, signIn.then)} />}
    </>
  );
}
