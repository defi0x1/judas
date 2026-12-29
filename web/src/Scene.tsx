import type { Player, Result } from "./api";
import { signed } from "./logic";
import { Avatar, Icon, Name } from "./ui";

type Props = {
  seats: number;
  players: Player[];
  me?: string;
  sealed: Set<string>;
  result: Result | null;
  /** How many cards are turned over, from the left. */
  shown: number;
  /** Amounts appear once every card is turned. */
  settled: boolean;
};

/** One card per seat. It lies face down once the vote is sealed and turns at the reveal. */
export function Scene({ seats, players, me, sealed, result, shown, settled }: Props) {
  return (
    <ol className={`seats${seats > 7 ? " crowd" : ""}`}>
      {Array.from({ length: seats }, (_, i) => {
        const player = players[i];
        if (!player) return <li key={i} className="seat"><div className="slot">Open seat</div></li>;
        const vote = result?.votes.find((v) => v.player === player.id);
        const open = vote !== undefined && i < shown;
        const down = vote !== undefined || sealed.has(player.id);
        const says = open ? `voted ${vote.vote}` : down ? "vote sealed" : "has not voted";
        return (
          <li key={player.id} className={`seat${player.id === me ? " mine" : ""}`} aria-label={`${player.name}, ${says}`}>
            {down ? (
              <div className={`card${open ? " open" : ""}`}>
                <div className="card-back"><Icon name="lock" /></div>
                <div className={`card-face ${open ? vote.vote : ""}`}>
                  {open && <><Icon name={vote.vote} /><b>{vote.vote === "betray" ? "Betray" : "Loyal"}</b></>}
                </div>
              </div>
            ) : (
              <div className="slot taken"><Avatar player={player} /></div>
            )}
            <Name player={player} />
            {settled && vote && <Delta n={vote.delta} />}
          </li>
        );
      })}
    </ol>
  );
}

export const Delta = ({ n }: { n: number }) => (
  <span className={`delta num ${n > 0 ? "up" : n < 0 ? "down" : ""}`}>{signed(n)}</span>
);
