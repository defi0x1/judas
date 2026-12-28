import { useEffect, useRef, useState } from "react";
import { api, type Player, type Result, type Table, type Vote } from "./api";
import { go, syncClock, useNow, usePoll } from "./hooks";
import { type SealCheck, amount, checkSeals, clock, outcomeSentence } from "./logic";
import { Delta, Scene } from "./Scene";
import { Icon, Link, Name, Offline, Portrait, type Shell } from "./ui";

export function TablePage({ id, shell }: { id: string; shell: Shell }) {
  const [over, setOver] = useState(false);
  const poll = usePoll(id, (signal) => api.table(id, signal).then(syncClock), over ? null : 1000);
  const { data: table, error } = poll;
  const gone = error?.status === 404;
  const done = table?.phase === "done";
  useEffect(() => { if (done || gone) setOver(true); }, [done, gone]);

  // Only people who watched the vote get the slow reveal.
  const live = useRef(false);
  if (table && !done) live.current = true;
  const animate = live.current && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const seats = table?.players.length ?? 0;
  const [turned, setTurned] = useState(0);
  useEffect(() => {
    if (!done || !animate || turned > seats) return;
    const timer = setTimeout(() => setTurned(turned + 1), seats > 7 ? 450 : 800);
    return () => clearTimeout(timer);
  }, [done, animate, turned, seats]);
  const settled = done && (!animate || turned > seats);

  const { me, refreshMe } = shell;
  useEffect(() => { if (settled) refreshMe(); }, [settled, refreshMe]);

  if (gone) {
    return (
      <main className="lost">
        <h1>This table is gone</h1>
        <p>A table that doesn't fill within 15 minutes closes and every stake goes back. The link could also be wrong.</p>
        <Link to="/" className="btn main big">See live tables</Link>
      </main>
    );
  }
  if (!table) return <main className="lost"><p>Finding the table</p>{error && <Offline />}</main>;

  const seated = table.players.some((p) => p.id === me?.id);
  const isFinal = table.kind === "final";
  return (
    <main className="page">
      <div className="centre">
        <section className="stage">
          <header className="stage-top">
            <h1>{title(table, Boolean(settled))}</h1>
            <span className="pot"><Icon name="coin" />{isFinal ? "Chest" : "Pot"} <b className="num">{amount(table.pot)}</b></span>
          </header>
          {table.private && <p className="note">Friends table: same stakes, but it doesn't count towards tonight's final, records or leaderboards.</p>}
          <Scene
            seats={table.seats} players={table.players} me={me?.id}
            sealed={new Set(table.sealed.map((s) => s.player))}
            result={table.result} shown={settled ? table.seats : turned} settled={Boolean(settled)}
          />
        </section>
        {table.phase === "open" && <OpenPanel table={table} seated={seated} shell={shell} set={poll.set} />}
        {table.phase === "voting" && <VotePanel table={table} seated={seated} shell={shell} set={poll.set} />}
        {settled && table.result && <DonePanel table={table} result={table.result} shell={shell} />}
      </div>
      <aside className="side">
        <Chat table={table} canTalk={seated && !done} shell={shell} set={poll.set} />
      </aside>
      {error?.offline && <Offline />}
    </main>
  );
}

function title(table: Table, settled: boolean): string {
  if (table.phase === "open") return "Waiting for players";
  if (table.phase === "voting") return table.kind === "final" ? "Tonight's final" : "Loyal or betray?";
  if (!settled) return "Turning the cards";
  if (table.result?.outcome === "lone_judas") return "One Judas at the table";
  return table.result?.outcome === "all_loyal" ? "Nobody betrayed" : "Judases caught";
}

type PanelProps = { table: Table; seated: boolean; shell: Shell; set: (table: Table) => void };

function OpenPanel({ table, seated, shell: { busy, run, refreshMe }, set }: PanelProps) {
  const link = `${location.origin}/t/${table.id}`;
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const free = table.seats - table.players.length;

  const copy = async () => {
    input.current?.select();
    try {
      await navigator.clipboard.writeText(link);
      setCopied("Copied");
    } catch {
      setCopied("Press copy on your keyboard");
    }
  };

  return (
    <section className="panel under">
      <p className="lead">
        {free} more {free === 1 ? "player" : "players"} and the vote starts. {!seated && `A seat costs ${amount(table.stake)} play $JUDAS.`}
      </p>
      {seated ? (
        <button className="btn" disabled={busy} onClick={() => run(async () => { await api.leave(table.id); refreshMe(); go("/"); })}>
          Leave and get {amount(table.stake)} back
        </button>
      ) : (
        free > 0 && (
          <button className="btn main big" disabled={busy} onClick={() => run(async () => { set(await api.sit(table.id)); refreshMe(); })}>
            Sit down
          </button>
        )
      )}
      <label htmlFor="invite">Invite link</label>
      <div className="invite">
        <input id="invite" ref={input} readOnly value={link} onFocus={(e) => e.target.select()} />
        <button className="btn" onClick={() => void copy()}>Copy invite link</button>
      </div>
      <p className="muted" role="status">{copied}</p>
    </section>
  );
}

function VotePanel({ table, seated, shell: { busy, run }, set }: PanelProps) {
  const left = (table.ends_at ?? 0) - useNow();
  const [pick, setPick] = useState<{ vote: Vote; at: number } | null>(null);
  const sealed = table.sealed.length;

  const tap = (vote: Vote) => {
    if (pick?.vote !== vote) return setPick({ vote, at: Date.now() });
    // An accidental double tap is not a decision.
    if (Date.now() - pick.at < 400) return;
    run(async () => set(await api.vote(table.id, vote)));
  };

  const others = table.seats - 1;
  const half = Math.floor(table.stake / 2);
  const lines: { [v in Vote]: string } =
    table.kind === "final"
      ? {
          loyal: `No stake, nothing to lose. If two or more betray, the loyal players split ${amount(Math.floor(table.pot / 2))}.`,
          betray: `Only you betray: you take ${amount(Math.floor(table.pot / 2))}. Anyone else does too: you get nothing.`,
        }
      : {
          loyal: `Win a share if two or more betray. Lose ${amount(half)} if one does. Otherwise you get your stake back.`,
          betray: `Win ${amount(half * others)} if you are the only one. Lose all ${amount(table.stake)} if anyone else betrays too.`,
        };

  return (
    <section className="panel under">
      <div className="clock">
        <b className="num" role="timer">{left > 0 ? clock(left) : "Counting votes"}</b>
        <span>{sealed} of {table.seats} votes sealed</span>
      </div>
      {!seated ? (
        <p className="lead">You are watching. The cards turn when everyone has voted or time runs out.</p>
      ) : table.my_vote ? (
        <p className={`my-vote ${table.my_vote}`}>
          <Icon name={table.my_vote === "betray" ? "dagger" : "heart"} />
          <span>You voted {table.my_vote === "betray" ? "BETRAY" : "LOYAL"}. It's sealed, and the other players can't see it until the cards turn.</span>
        </p>
      ) : (
        <>
          <div className="choices">
            {(["loyal", "betray"] as const).map((vote) => (
              <button
                key={vote} className={`choice ${vote}`} aria-pressed={pick?.vote === vote}
                disabled={busy || left <= 0} onClick={() => tap(vote)}
              >
                <span className="choice-name"><Icon name={vote === "betray" ? "dagger" : "heart"} />{vote === "betray" ? "BETRAY" : "LOYAL"}</span>
                <span>{lines[vote]}</span>
                <b className="confirm">{pick?.vote === vote ? "Tap again to seal it" : `Vote ${vote}`}</b>
              </button>
            ))}
          </div>
          <p className="muted">Your vote is final. If you don't vote in time, you count as loyal.</p>
        </>
      )}
    </section>
  );
}

function DonePanel({ table, result, shell: { busy, run } }: { table: Table; result: Result; shell: Shell }) {
  const sentence = outcomeSentence(table, result);
  const share = `https://x.com/intent/post?${new URLSearchParams({
    text: `${sentence}\n\nWould you have betrayed? $JUDAS`,
    url: `${location.origin}/t/${table.id}`,
  })}`;
  const again = async () => go(`/t/${(await (table.private ? api.openFriends() : api.quick())).id}`);
  return (
    <section className="panel under">
      <p className="outcome" role="status">{sentence}</p>
      <ul className="results">
        {result.votes.map((v) => {
          const player = seatOf(table, v.player);
          return (
            <li key={v.player}>
              <Portrait id={v.player} />
              <span className="grow">
                <Name player={player} />
                <span className={v.vote}>{v.nonce === null ? "Didn't vote, counts as loyal" : v.vote === "betray" ? "Betrayed" : "Loyal"}</span>
              </span>
              <Delta n={v.delta} />
            </li>
          );
        })}
      </ul>
      {(result.burned > 0 || result.to_chest > 0) && (
        <p className="spill">
          <span>Burned <b className="num">{amount(result.burned)}</b></span>
          {table.kind === "table" && <span>Into the chest <b className="num">{amount(result.to_chest)}</b></span>}
        </p>
      )}
      <div className="actions">
        <button className="btn main big" disabled={busy} onClick={() => run(again)}>
          {table.private ? "Play again with friends" : "Play again"}
        </button>
        <a className="btn big" href={share} target="_blank" rel="noreferrer">Share on X</a>
      </div>
      <Seals table={table} result={result} />
    </section>
  );
}

const seatOf = (table: Table, id: string): Player => table.players.find((p) => p.id === id) ?? { id, name: "Someone", bot: false };

function Seals({ table, result }: { table: Table; result: Result }) {
  const [checks, setChecks] = useState<SealCheck[] | null>(null);
  // Browsers only offer hashing on https and localhost.
  const canHash = typeof crypto.subtle !== "undefined";
  const says = { match: "Match", mismatch: "Mismatch", no_vote: "No vote" };
  const open = () => { if (canHash && !checks) void checkSeals(table, result).then(setChecks); };
  return (
    <details className="seals" onToggle={open}>
      <summary>Check the seals</summary>
      <p>
        Each vote was published as a sha256 hash the moment it was cast. Your browser now hashes the revealed votes again.
        A match means the vote wasn't changed. It doesn't prove that the server never read a vote early.
      </p>
      {!canHash && <p className="bad">This browser can't compute hashes on a plain http page. Open the site over https to check.</p>}
      <ul>
        {checks?.map((c) => (
          <li key={c.player}>
            <Name player={seatOf(table, c.player)} />
            <b className={c.state}>{says[c.state]}</b>
            {c.seal && <code>{c.seal}</code>}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Chat({ table, canTalk, shell: { busy, run }, set }: { table: Table; canTalk: boolean; shell: Shell; set: (t: Table) => void }) {
  const [text, setText] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const atEnd = useRef(true);
  const last = table.chat.at(-1)?.at;
  useEffect(() => {
    if (atEnd.current) list.current?.scrollTo(0, list.current.scrollHeight);
  }, [last]);

  return (
    <section className="panel chat">
      <h2>Table talk</h2>
      <ul
        ref={list} tabIndex={0} aria-label="Messages"
        onScroll={(e) => { const l = e.currentTarget; atEnd.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40; }}
      >
        {table.chat.length === 0 && <li className="muted">{table.phase === "done" ? "Nobody said a word." : "Silence so far. Someone should promise loyalty."}</li>}
        {table.chat.map((m) => (
          <li key={`${m.at}${m.player}`}>
            <Portrait id={m.player} />
            <span><Name player={{ name: m.name, bot: seatOf(table, m.player).bot }} /> {m.text}</span>
          </li>
        ))}
      </ul>
      {canTalk && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const said = text.trim();
            if (said) run(async () => { set(await api.chat(table.id, said)); setText(""); });
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} aria-label="Message" placeholder="Say something" autoComplete="off" />
          <button className="btn" disabled={busy || !text.trim()}>Send</button>
        </form>
      )}
    </section>
  );
}
