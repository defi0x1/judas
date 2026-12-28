import { useEffect, useRef, useState } from "react";
import { ApiError, api, getToken, setToken, whenSignedOut } from "./api";
import { syncClock, usePath, usePoll } from "./hooks";
import { How } from "./How";
import { LobbyPage } from "./LobbyPage";
import { amount, isAddress } from "./logic";
import { TablePage } from "./TablePage";
import { Icon, Link, Offline, Portrait, type Shell } from "./ui";

type Action = () => Promise<void>;

export function App() {
  const path = usePath();
  const [token, showToken] = useState(getToken);
  /** Open sign-in dialog, with what to do once a name is chosen. */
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

  const shell: Shell = { lobby: lobby.data, me: me.data, busy, run: (a) => void run(a), refreshMe: me.refresh };
  const player = me.data;
  const stake = lobby.data?.config.stake;
  const mint = lobby.data?.config.mint ?? null;
  const broke = player && stake !== undefined && !player.table && player.balance < stake;

  return (
    <>
      <header className="nav">
        <Link to="/" className="logo">
          <svg viewBox="0 0 24 28" aria-hidden="true">
            <path d="M12 0c4 5 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 2-6 6-11Z" fill="var(--red)" />
            <path d="M8 18h8v7H8Z" fill="var(--text)" />
            <path d="M3 25h18v3H3Z" fill="var(--amber)" />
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
            <span className="wallet" title={`${player.name}, play $JUDAS balance`}>
              <Portrait id={player.id} />
              <span className="wallet-name">{player.name}</span>
              <Icon name="coin" />
              <b className="num">{amount(player.balance)}</b>
            </span>
          ) : (
            !token && <button className="btn main" onClick={() => setSignIn({ then: null })}>Sign in</button>
          )}
        </div>
      </header>

      {player?.final_table && player.final_table !== tableId && (
        <Link to={`/t/${player.final_table}`} className="banner final">
          <Icon name="flame" /> You are in tonight's final. Go and vote now.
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
          <button aria-label="Dismiss" onClick={() => setProblem(null)}><Icon name="close" /></button>
        </div>
      )}
      {signIn && <SignIn onClose={() => setSignIn(null)} onJoined={(t) => joined(t, signIn.then)} />}
    </>
  );
}

function SignIn({ onClose, onJoined }: { onClose: () => void; onJoined: (token: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => dialog.current?.showModal(), []);

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      onJoined((await api.join(name.trim().normalize("NFC"))).token);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That didn't work. Try again.");
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className="sign-in" onClose={onClose} aria-labelledby="sign-in-title">
      <form onSubmit={(e) => { e.preventDefault(); void join(); }}>
        <button type="button" className="close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        <h2 id="sign-in-title">Pick a name</h2>
        <p>It's free. You start with play $JUDAS, and there is nothing to connect.</p>
        <label htmlFor="name">Name</label>
        <input
          id="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus required
          autoComplete="off" spellCheck={false} aria-describedby={error ? "name-error" : undefined}
        />
        {error && <p id="name-error" className="bad" role="alert">{error}</p>}
        <button className="btn main big" disabled={busy || !name.trim()}>Take this name</button>
      </form>
    </dialog>
  );
}
