import type { Lobby } from "./api";
import { amount } from "./logic";

export function How({ lobby }: { lobby: Lobby | null }) {
  if (!lobby) return <main className="lost"><p>Loading</p></main>;
  const { seats, stake, vote_secs, start_balance, final_seats, final_vote_secs, final_min_tables } = lobby.config;
  const half = Math.floor(stake / 2);

  return (
    <main className="how">
      <h1>How it works</h1>
      <p className="lead">
        {seats} players each stake {amount(stake)} play $JUDAS. They have {vote_secs} seconds to talk and vote loyal or betray in
        secret. Votes are then revealed together.
      </p>

      <section>
        <h2>Payouts</h2>
        <table>
          <thead><tr><th>Votes</th><th>Betrayers</th><th>Loyal players</th></tr></thead>
          <tbody>
            <tr><td>All loyal</td><td>None</td><td>Stake returned</td></tr>
            <tr><td>One betrays</td><td className="up">+{amount(half * (seats - 1))}</td><td className="down">{"\u2212"}{amount(half)}</td></tr>
            <tr><td>Two or more betray</td><td className="down">{"\u2212"}{amount(stake)} each</td><td className="up">Share 50% of the lost stakes</td></tr>
          </tbody>
        </table>
        <p>
          Of the stakes lost by two or more betrayers, 25% is burned and 25% goes to the final chest. A vote can't be changed. No
          vote in time counts as loyal.
        </p>
      </section>

      <section>
        <h2>Daily final</h2>
        <p>
          The top {final_seats} players of the day, with at least {final_min_tables} public tables, vote over the chest in{" "}
          {final_vote_secs} seconds. They stake nothing.
        </p>
        <ul>
          <li><b>All loyal:</b> the chest is burned.</li>
          <li><b>One betrays:</b> that player takes half. The rest is burned.</li>
          <li><b>Two or more betray:</b> loyal players split half. The rest is burned.</li>
        </ul>
        <p>With fewer than {final_seats} qualified players, the chest rolls over.</p>
      </section>

      <section>
        <h2>Friends tables</h2>
        <p>Joined by link only. Same stakes, but not counted in rankings or the final. Tables that don't fill in 15 minutes are refunded.</p>
      </section>

      <section>
        <h2>Money</h2>
        <p>
          This version uses free play $JUDAS with no money value. You start with {amount(start_balance)} and can refill when you
          run out. Your wallet only signs a message to log in, never a transaction.
        </p>
        <p>The team takes nothing from tables. After launch, its revenue is the creator fee from trading $JUDAS on pump.fun.</p>
      </section>
    </main>
  );
}
