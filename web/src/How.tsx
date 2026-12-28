import type { Lobby, Player, Result, Vote } from "./api";
import { amount } from "./logic";
import { Scene } from "./Scene";

const NAMES = ["Ana", "Ben", "Chi", "Dan", "Eva", "Finn", "Gia", "Hugo", "Ivy"];
const cast = (n: number): Player[] =>
  Array.from({ length: n }, (_, i) => ({ id: `how-${i}`, name: NAMES[i] ?? `Player ${i + 1}`, bot: false }));

export function How({ lobby }: { lobby: Lobby | null }) {
  if (!lobby) return <main className="lost"><p>Loading the rules</p></main>;
  const { seats, stake, vote_secs, start_balance, final_seats, final_vote_secs, final_min_tables } = lobby.config;
  const half = Math.floor(stake / 2);
  const players = cast(seats);
  const share = Math.floor(stake / (seats - 2));

  const example = (judases: number[], judas: number, loyal: number) => {
    const votes = players.map((p, i) => {
      const vote: Vote = judases.includes(i) ? "betray" : "loyal";
      return { player: p.id, vote, nonce: null, delta: vote === "betray" ? judas : loyal };
    });
    const result: Result = { outcome: "all_loyal", votes, burned: 0, to_chest: 0, ended_at: 0 };
    return <Scene seats={seats} players={players} result={result} shown={seats} settled />;
  };

  return (
    <main className="how">
      <h1>How JUDAS works</h1>
      <p className="lead">
        {seats} players each put {amount(stake)} play $JUDAS on a table. You have {vote_secs} seconds to talk and vote
        LOYAL or BETRAY in secret. Then the cards turn over, one by one, and the votes decide what each player walks away with.
      </p>

      <section>
        <h2>Everyone is loyal</h2>
        <p>Every player gets their {amount(stake)} back.</p>
        {example([], 0, 0)}
      </section>
      <section>
        <h2>Exactly one Judas</h2>
        <p>The Judas takes half of every other stake: {amount(half * (seats - 1))} in total. Everyone else loses {amount(half)}.</p>
        {example([1], half * (seats - 1), -half)}
      </section>
      <section>
        <h2>Two or more Judases</h2>
        <p>
          They lose their whole stake. Of that, 50% goes to the loyal players, 25% is burned and 25% goes into the chest called
          30 pieces of silver. With two Judases, each loyal player gains {amount(share)}.
        </p>
        {example([1, 3], -stake, share)}
      </section>
      <p>A vote can't be changed once it is sealed. If you don't vote in time, you count as loyal.</p>

      <section>
        <h2>The nightly final</h2>
        <p>
          The {final_seats} best players of the day, with at least {final_min_tables} tables played, vote over the chest. They
          have {final_vote_secs} seconds and put in no stake.
        </p>
        <ul>
          <li><b>Nobody betrays:</b> the whole chest is burned.</li>
          <li><b>One Judas:</b> takes half. The other half is burned.</li>
          <li><b>Two or more:</b> the loyal players split half. The other half is burned.</li>
        </ul>
        <p>If fewer than {final_seats} players qualify, the chest stays for the next final.</p>
      </section>

      <section>
        <h2>Friends tables</h2>
        <p>
          They are reachable only by link and play with the same stakes, but don't count towards tonight's {final_seats}, records
          or leaderboards. Any table that doesn't fill within 15 minutes closes and refunds everyone.
        </p>
      </section>

      <section>
        <h2>Where the money goes</h2>
        <div className="flows">
          <div>
            <h3>On the tables</h3>
            <p>
              Play $JUDAS only. Every stake goes back to players, into the chest, or is burned. The team takes no cut of any
              table.
            </p>
          </div>
          <div>
            <h3>From the coin</h3>
            <p>
              When people trade the $JUDAS coin on pump.fun, creator fees go to the team. That is the team's revenue. It never
              touches a table.
            </p>
          </div>
        </div>
      </section>

      <section>
        <h2>What play $JUDAS means</h2>
        <p>
          This version is free. Your wallet only proves who you are: you sign a message, never a transaction. You start with {amount(start_balance)} play $JUDAS, and you can refill when you can't afford a
          seat. It isn't the coin, it has no money value, and you can't withdraw or trade it. Burning play $JUDAS removes it from
          the game and does nothing to the coin.
        </p>
      </section>
    </main>
  );
}
