import type { CSSProperties } from "react";
import type { Player, Result } from "./api";
import { signed } from "./logic";
import { Icon, Name, Portrait } from "./ui";

type Props = {
  seats: number;
  players: Player[];
  me?: string;
  /** Players whose vote is sealed: a face-down card. */
  sealed?: Set<string>;
  result?: Result | null;
  /** How many cards are turned over, from the left. */
  shown?: number;
  /** Amounts appear once every card is turned. */
  settled?: boolean;
  /** Only people and candles: no names, no cards. */
  bare?: boolean;
};

/** The long table: everyone along one side, facing you, a candle each. */
export function Scene({ seats, players, me, sealed, result, shown = 0, settled = false, bare = false }: Props) {
  const crowd = seats > 7;
  return (
    <div className={`scene${crowd ? " crowd" : ""}${bare ? " bare" : ""}`} style={{ "--n": seats } as CSSProperties}>
      <ol className="seats">
        {Array.from({ length: seats }, (_, i) => {
          const player = players[i];
          if (!player) {
            return (
              <li key={i} className="seat empty" aria-label="Free seat">
                <svg className="bust" viewBox="0 4 100 106" aria-hidden="true">
                  <path d="M5 112C6 80 27 69 50 69s44 11 45 43M50 19a19 22 0 1 0 0 44 19 22 0 1 0 0-44Z" />
                </svg>
                <div className="setting"><Candle /></div>
                {!bare && <div className="place" />}
              </li>
            );
          }
          const vote = result?.votes.find((v) => v.player === player.id);
          const open = vote !== undefined && i < shown;
          const hasCard = !bare && (vote !== undefined || sealed?.has(player.id));
          const says = open ? (vote.vote === "betray" ? "voted betray" : "voted loyal") : hasCard ? "vote sealed" : "";
          return (
            <li key={player.id} className={`seat${open && vote.vote === "betray" ? " judas" : ""}`} aria-label={`${player.name} ${says}`}>
              <Portrait id={player.id} bust />
              <div className="setting">
                <Candle />
                {hasCard && (
                  <div className={`card${open ? " open" : ""}`}>
                    <div className="card-back" />
                    <div className={`card-face ${vote?.vote ?? ""}`}>
                      {open && <Icon name={vote.vote === "betray" ? "dagger" : "heart"} />}
                    </div>
                  </div>
                )}
              </div>
              {!bare && (
                <div className={`place${player.id === me ? " mine" : ""}`}>
                  <Name player={player} />
                  {settled && vote && <Delta n={vote.delta} />}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {crowd && !bare && (
        <ul className="roster">
          {players.map((p) => (
            <li key={p.id} className={sealed?.has(p.id) ? "voted" : ""}>
              <Portrait id={p.id} />
              <Name player={p} />
              {!result && sealed?.has(p.id) && <Icon name="lock" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const Candle = () => (
  <svg className="candle" viewBox="0 0 20 50" aria-hidden="true">
    <path className="flame" d="M10 1c4 5 6 8 6 12a6 6 0 0 1-12 0c0-4 2-7 6-12Z" />
    <path className="wax" d="M6 21h8v23H6Z" />
    <path className="dish" d="M1 44h18v2q0 4-4 4H5q-4 0-4-4Z" />
  </svg>
);

export const Delta = ({ n }: { n: number }) => (
  <span className={`delta num ${n > 0 ? "up" : n < 0 ? "down" : ""}`}>{signed(n)}</span>
);
