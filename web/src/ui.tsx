import type { CSSProperties, MouseEvent, ReactNode } from "react";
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
  loyal: "M6.400 12.600 2.200 8.400l1.500-1.500 2.700 2.700 5.900-5.900 1.500 1.500Z",
  betray: "m4 2.500 4 4 4-4L13.500 4l-4 4 4 4L12 13.500l-4-4-4 4L2.500 12l4-4-4-4Z",
  lock: "M4 7V5a4 4 0 0 1 8 0v2h1v7H3V7Zm2 0h4V5a2 2 0 0 0-4 0Z",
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

/** Initials on a quiet colour that stays the same for the same player. */
export function Avatar({ player }: { player: Pick<Player, "id" | "name"> }) {
  let hash = 0;
  for (const c of player.id) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const words = player.name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const initials = words.length > 1 ? words.slice(0, 2).map((w) => [...w][0]).join("") : [...player.name].slice(0, 2).join("");
  return (
    <span className="avatar" style={{ "--hue": (hash % 12) * 30 } as CSSProperties} aria-hidden="true">
      {initials.toUpperCase()}
    </span>
  );
}
