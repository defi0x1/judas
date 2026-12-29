import { useState } from "react";
import { ApiError, api, type Lobby, type TableCard } from "./api";
import { go, useNow, usePoll } from "./hooks";
import { ago, amount, isAddress, outcomeSentence, usd } from "./logic";
import { Delta } from "./Scene";
import { Avatar, Countdown, Icon, Link, Name, type Shell } from "./ui";

export function LobbyPage({ shell, failed }: { shell: Shell; failed: boolean }) {
  const { lobby, me, busy, run } = shell;
  const [tab, setTab] = useState<"live" | "revealed">("live");
  if (!lobby) return <main className="lost"><p>{failed ? "Waiting for the server" : "Loading"}</p></main>;

  const { config } = lobby;
  const inLine = lobby.contenders.filter((c) => c.qualified).slice(0, config.final_seats);

  return (
    <>
      <Strip recent={lobby.recent} />
      <main className="page">
        <div className="centre">
          <section className="hero">
            <div className="hero-top">
              <div>
                <h1>Five players. One secret vote.</h1>
                <p>
                  Each player stakes {amount(config.stake)} play $JUDAS and votes loyal or betray. A lone betrayer takes half of
                  every other stake. Two or more lose everything.
                </p>
                <div className="actions">
                  {me?.table ? (
                    <Link to={`/t/${me.table}`} className="btn main big">Return to your seat</Link>
                  ) : (
                    <>
                      <button className="btn main big" disabled={busy} onClick={() => run(async () => go(`/t/${(await api.quick()).id}`))}>
                        Take a seat
                      </button>
                      <button className="btn big" disabled={busy} onClick={() => run(async () => go(`/t/${(await api.openFriends()).id}`))}>
                        Play with friends
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="chest">
                {lobby.final_table ? (
                  <>
                    <h2>Tonight's final</h2>
                    <p className="chest-big">Voting now</p>
                    <Link to={`/t/${lobby.final_table}`} className="btn">Watch the final</Link>
                  </>
                ) : (
                  <>
                    <h2>Final chest</h2>
                    <p className="chest-big num">{amount(lobby.chest)}</p>
                    <p>Next final in <b><Countdown to={lobby.next_final} /></b></p>
                    {lobby.last_final && <Link to={`/t/${lobby.last_final}`} className="quiet">Last final</Link>}
                  </>
                )}
              </div>
            </div>
            <div className="line">
              <span>Tonight's final <b className="num">{inLine.length} of {config.final_seats}</b> qualified</span>
              <span className="line-seats">
                {Array.from({ length: config.final_seats }, (_, i) => {
                  const p = inLine[i];
                  return p ? <Avatar key={p.id} player={p} /> : <span key={i} className="free" />;
                })}
              </span>
            </div>
          </section>

          <section className="feed">
            <div className="tabs">
              <button aria-pressed={tab === "live"} onClick={() => setTab("live")}>
                Live tables <span className="count num">{lobby.tables.length}</span>
              </button>
              <button aria-pressed={tab === "revealed"} onClick={() => setTab("revealed")}>Results</button>
            </div>
            {tab === "live" ? (
              lobby.tables.length === 0 ? (
                <p className="nothing">No open tables. Take a seat to start one.</p>
              ) : (
                <div className="cards">
                  {lobby.tables.map((t) => <LiveCard key={t.id} table={t} shell={shell} />)}
                </div>
              )
            ) : lobby.recent.length === 0 ? (
              <p className="nothing">No results yet.</p>
            ) : (
              lobby.recent.map((t) => <Revealed key={t.id} table={t} />)
            )}
          </section>
        </div>

        <aside className="side">
          <Coin mint={config.mint} teamWallet={config.team_wallet} />
          <Contenders lobby={lobby} />
          <Board title="Top betrayers" empty="No lone betrayals yet." rows={lobby.judases} value={(p) => p.steals} unit={["win", "wins"]} />
          <Board title="Most loyal" empty="No loyal votes yet." rows={lobby.loyalists} value={(p) => p.loyal} unit={["loyal vote", "loyal votes"]} />
        </aside>
      </main>
    </>
  );
}

function Strip({ recent }: { recent: TableCard[] }) {
  const wins = recent.flatMap((t) => {
    const vote = t.result?.outcome === "lone_judas" ? t.result.votes.find((v) => v.vote === "betray") : undefined;
    const player = t.players.find((p) => p.id === vote?.player);
    return vote && player ? [{ id: t.id, player, delta: vote.delta }] : [];
  });
  return (
    <div className="strip" role="region" aria-label="Recent lone betrayals" tabIndex={0}>
      <span className="muted">Latest wins</span>
      {wins.length === 0 && <span className="muted">None yet</span>}
      {wins.map((w) => (
        <Link key={w.id} to={`/t/${w.id}`}>
          <Avatar player={w.player} />{w.player.name}
          {w.player.bot && <span className="bot">bot</span>}
          <Delta n={w.delta} />
        </Link>
      ))}
    </div>
  );
}

function LiveCard({ table, shell: { me, busy, run } }: { table: TableCard; shell: Shell }) {
  const free = table.seats - table.players.length;
  const seated = table.players.some((p) => p.id === me?.id);
  const to = `/t/${table.id}`;
  return (
    <article className="live">
      <header>
        <b>
          {table.phase === "open" ? `${free} ${free === 1 ? "seat" : "seats"} free` : table.kind === "final" ? "Final, voting" : "Voting"}
        </b>
        {table.ends_at !== null && <span className="timer"><Countdown to={table.ends_at} /></span>}
        <span className="pot">Pot <b className="num">{amount(table.pot)}</b></span>
      </header>
      <Link to={to} className="bench">
        {Array.from({ length: table.seats }, (_, i) => {
          const p = table.players[i];
          return p ? <Avatar key={p.id} player={p} /> : <span key={i} className="free" />;
        })}
        <span className="sr">See who is at this table</span>
      </Link>
      <footer>
        <span className="who">
          {table.players.map((p) => <span key={p.id}>{p.name}{p.bot && <span className="bot">bot</span>}</span>)}
        </span>
        {seated ? (
          <Link to={to} className="btn">Go back</Link>
        ) : table.phase === "open" ? (
          <button className="btn" disabled={busy} onClick={() => run(async () => { await api.sit(table.id); go(to); })}>Sit down</button>
        ) : (
          <Link to={to} className="btn">Watch</Link>
        )}
      </footer>
    </article>
  );
}

function Revealed({ table }: { table: TableCard }) {
  const now = useNow();
  const { result } = table;
  if (!result) return null;
  const judas = table.players.find((p) => result.votes.some((v) => v.player === p.id && v.vote === "betray"));
  return (
    <article className="post">
      {judas ? <Avatar player={judas} /> : <span className="avatar all-loyal"><Icon name="loyal" /></span>}
      <div>
        <p className="post-by">
          {judas ? <Name player={judas} /> : <span className="name">Everyone</span>}
          <span className="muted">{ago(now - result.ended_at)}</span>
        </p>
        <Link to={`/t/${table.id}`} className="post-what">{outcomeSentence(table, result)}</Link>
        <ul className="votes">
          {result.votes.map((v) => {
            const p = table.players.find((x) => x.id === v.player);
            return (
              <li key={v.player} className={v.vote}>
                {p && <Avatar player={p} />}
                <Icon name={v.vote} />
                <span className="sr">{p?.name} voted {v.vote}</span>
                {p?.bot && <span className="bot">bot</span>}
                <Delta n={v.delta} />
              </li>
            );
          })}
        </ul>
      </div>
    </article>
  );
}

function Contenders({ lobby: { contenders, config } }: { lobby: Lobby }) {
  return (
    <section className="panel">
      <h2>Final standings</h2>
      <p className="muted">Top {config.final_seats} by winnings today, minimum {config.final_min_tables} tables.</p>
      {contenders.length === 0 && <p className="nothing">No games today.</p>}
      <ol>
        {contenders.slice(0, config.final_seats).map((c, i) => (
          <li key={c.id}>
            <span className="rank num">{i + 1}</span>
            <Avatar player={c} />
            <span className="grow">
              <Name player={c} />
              <span className={c.qualified ? "in" : "muted"}>
                {c.qualified ? "Qualified" : `${c.day_tables} of ${config.final_min_tables} tables`}
              </span>
            </span>
            <Delta n={c.day_net} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function Board({ title, empty, rows, value, unit }: {
  title: string;
  empty: string;
  rows: Lobby["judases"];
  value: (p: Lobby["judases"][number]) => number;
  unit: [string, string];
}) {
  const ranked = rows.filter((p) => value(p) > 0).slice(0, 5);
  return (
    <section className="panel">
      <h2>{title}</h2>
      {ranked.length === 0 && <p className="nothing">{empty}</p>}
      <ol>
        {ranked.map((p) => (
          <li key={p.id}>
            <Avatar player={p} />
            <span className="grow"><Name player={p} /></span>
            <span><b className="num">{amount(value(p))}</b> <span className="muted">{unit[value(p) === 1 ? 0 : 1]}</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Pair = { liquidity?: { usd?: number }; marketCap?: number; fdv?: number; volume?: { h24?: number } };

async function loadMarket(mint: string, signal: AbortSignal) {
  const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, { signal });
  const pairs: unknown = await res.json();
  if (!res.ok || !Array.isArray(pairs)) throw new ApiError("No market data.", res.status, false);
  const liquid = (p: Pair) => p.liquidity?.usd ?? 0;
  const best = (pairs as Pair[]).toSorted((a, b) => liquid(b) - liquid(a))[0];
  return { cap: best?.marketCap ?? best?.fdv, volume: best?.volume?.h24 };
}

function Coin({ mint, teamWallet }: { mint: string | null; teamWallet: string | null }) {
  const address = isAddress(mint) ? mint : null;
  const market = usePoll(address, (signal) => loadMarket(address!, signal), 60_000).data;
  return (
    <section className="panel coin">
      <h2>$JUDAS coin</h2>
      {address ? (
        <>
          {market && (market.cap !== undefined || market.volume !== undefined) && (
            <dl>
              {market.cap !== undefined && <div><dt>Market cap</dt><dd className="num">{usd(market.cap)}</dd></div>}
              {market.volume !== undefined && <div><dt>24h volume</dt><dd className="num">{usd(market.volume)}</dd></div>}
            </dl>
          )}
          <a className="btn main" href={`https://pump.fun/coin/${address}`} target="_blank" rel="noreferrer">Buy $JUDAS on pump.fun</a>
        </>
      ) : (
        <p>Not launched yet. Play $JUDAS is free.</p>
      )}
      <p className="muted">Creator fees from trading the coin are the team's revenue. They never touch the tables, and the team takes no cut of any table.</p>
      {isAddress(teamWallet) && (
        <p className="muted">
          Creator fees go to <a href={`https://solscan.io/account/${teamWallet}`} target="_blank" rel="noreferrer">{teamWallet.slice(0, 4)}…{teamWallet.slice(-4)}</a>
        </p>
      )}
    </section>
  );
}
