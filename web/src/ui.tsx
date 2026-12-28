import type { MouseEvent, ReactNode } from "react";
import type { Lobby, Me, Player } from "./api";
import { go, useNow } from "./hooks";
import { clock } from "./logic";

/** What every page gets from the shell. */
export type Shell = {
  lobby: Lobby | null;
  me: Me | null;
  busy: boolean;
  /** Runs an action, asking for a wallet first if needed, and shows what went wrong. */
  run: (action: () => Promise<void>) => void;
  refreshMe: () => void;
};

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const onClick = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return (
    <a href={to} className={className} onClick={onClick}>
      {children}
    </a>
  );
}

export function Countdown({ to }: { to: number }) {
  return <span className="num">{clock(to - useNow())}</span>;
}

const icons = {
  heart: "M8 14S2 10.300 2 6.200A3.200 3.200 0 0 1 8 4.600a3.200 3.200 0 0 1 6 1.600C14 10.300 8 14 8 14Z",
  dagger: "M8 15 6 9V6H3V4h3.500V1h3v3H13v2h-3v3Z",
  flame: "M8 1c3 3.200 4.500 5.400 4.500 8a4.500 4.500 0 0 1-9 0C3.500 6.400 5 4.200 8 1Z",
  coin: "M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 2a5 5 0 1 1 0 10A5 5 0 0 1 8 3Zm0 1.300a3.700 3.700 0 1 0 0 7.400 3.700 3.700 0 0 0 0-7.400Z",
  lock: "M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7Zm2 0h4V5a2 2 0 0 0-4 0Z",
  close: "m3.500 2.100 4.500 4.500 4.500-4.500 1.400 1.400L9.400 8l4.500 4.500-1.400 1.400L8 9.400l-4.500 4.500-1.400-1.400L6.600 8 2.100 3.500Z",
};
export const Icon = ({ name }: { name: keyof typeof icons }) => (
  <svg className={`icon icon-${name}`} viewBox="0 0 16 16" aria-hidden="true">
    <path d={icons[name]} fill="currentColor" fillRule="evenodd" />
  </svg>
);

export const Name = ({ player }: { player: Pick<Player, "name" | "bot"> }) => (
  <span className="name">
    <span className="name-text" title={player.name}>
      {player.name}
    </span>
    {player.bot && <span className="bot">bot</span>}
  </span>
);

export const Offline = () => (
  <p className="offline" role="status">
    Reconnecting
  </p>
);

const ROBES = ["#3A6BA5", "#B4502F", "#C8922E", "#4E8060", "#80509A", "#B0607F", "#3F8088", "#8F6E4C"];
const SKINS = ["#F2CDAE", "#E0AE86", "#C68C60", "#9C6540", "#6E452C"];
const HAIRS = ["#2B1A1E", "#5B3422", "#8C5A2C", "#C9A05A", "#B9B3BD", "#7E2F22"];

/** A person drawn from their id: the same id always gets the same robe, hair and face. */
export function Portrait({ id, bust = false }: { id: string; bust?: boolean }) {
  let h = 2166136261;
  const pick = (n: number) => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9;
    return ((h ^ (h >>> 13)) >>> 0) % n;
  };
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);

  const robe = pick(ROBES.length);
  const drape = ROBES[(robe + 1 + pick(ROBES.length - 1)) % ROBES.length];
  const skin = SKINS[pick(SKINS.length)];
  const hair = HAIRS[pick(HAIRS.length)];
  const style = pick(5);
  const beard = pick(4);
  const look = [-2.5, 0, 2.5][pick(3)]!;
  const eyes = pick(3);
  const mouth = ["M43 53q7 5 14 0", "M44 54h12", "M43 55q8 1 13-4", "M45 54a5 3.500 0 0 0 10 0Z"][pick(4)];
  const lean = bust ? pick(9) - 4 : 0;

  return (
    <svg className={bust ? "bust" : "face"} viewBox={bust ? "0 4 100 106" : "20 9 60 60"} aria-hidden="true">
      <g transform={`rotate(${lean} 50 110)`}>
        {style === 1 && <path d="M27 40C25 14 75 14 73 40l3 30H24Z" fill={hair} />}
        {style === 2 && <path d="M22 72C20 30 30 10 50 10s30 20 28 62Z" fill={drape} />}
        <path d="M3 112C4 80 26 69 50 69s46 11 47 43Z" fill={ROBES[robe]} />
        <path d="M62 69C78 73 94 84 97 112H58C44 98 34 86 30 72c6-2 24-4 32-3Z" fill={drape} />
        <path d="M42 56h16v12q-8 8-16 0Z" fill={skin} />
        <ellipse cx="50" cy="41" rx="19" ry="22" fill={skin} />
        {beard === 1 && <path d="M31 44c2 5 6 5 10 4 6-2 12-2 18 0 4 1 8 1 10-4 0 16-8 26-19 26S31 60 31 44Z" fill={hair} />}
        {beard === 2 && <path d="M43 57h14l-7 13Z" fill={hair} />}
        {beard === 3 && <path d="M40 51q10-6 20 0l-3 1.500H43Z" fill={hair} />}
        {style !== 3 && <path d="M30 40C28 24 36 17 50 17s22 7 20 23c-4-9-9-12-20-12s-16 3-20 12Z" fill={hair} />}
        {style === 3 && <path d="M31 46c-4-6-3-14 1-18l1 12Zm38 0c4-6 3-14-1-18l-1 12Z" fill={hair} />}
        {style === 4 && [32, 41, 50, 59, 68].map((x) => <circle key={x} cx={x} cy={x === 32 || x === 68 ? 28 : 20} r="8" fill={hair} />)}
        {[42, 58].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="41" rx="5" ry={eyes === 1 ? 3 : 5} fill="#fff" />
            <circle cx={x + look} cy="41.500" r="2.400" fill="#1B0E1A" />
            {eyes === 2 && <path d={`M${x - 6} 35h12v5h-12Z`} fill={skin} />}
          </g>
        ))}
        <path d={mouth} fill={beard === 1 ? "#F2CDAE" : "none"} stroke={beard === 1 ? "#F2CDAE" : "#3A1A22"} strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}
