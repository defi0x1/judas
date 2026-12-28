import type { Result, Table, TableCard, Vote } from "./api";

export const amount = (n: number) => Math.abs(n).toLocaleString("en-US");
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + amount(n);
export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

/** 42 s is "0:42", three hours is "3:00:00". Rounds up, so it reaches zero exactly when time is up. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h > 0 ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export function ago(ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  return m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`;
}

function names(list: string[]): string {
  if (list.length > 3) return `${list.slice(0, 2).join(", ")} and ${list.length - 2} others`;
  if (list.length < 2) return list.join("");
  return `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

/** The whole table in one or two sentences. */
export function outcomeSentence({ kind, players }: Pick<TableCard, "kind" | "players">, result: Result): string {
  const judases = result.votes.filter((v) => v.vote === "betray");
  const loyal = result.votes.length - judases.length;
  const who = names(judases.map((v) => players.find((p) => p.id === v.player)?.name ?? "Someone"));
  const burned = amount(result.burned);
  const took = amount(judases[0]?.delta ?? 0);

  if (kind === "final") {
    if (result.outcome === "all_loyal") return `Nobody betrayed the final. The whole chest of ${burned} burned.`;
    if (result.outcome === "lone_judas") return `${who} betrayed the final and took ${took}. The other ${burned} burned.`;
    if (loyal === 0) return `All ${judases.length} betrayed the final, so nobody was paid. ${burned} burned.`;
    const share = amount(result.votes.find((v) => v.vote === "loyal")?.delta ?? 0);
    return `${who} betrayed the final and got nothing. ${loyal === 1 ? "The one loyal player took" : `${loyal} loyal players each took`} ${share}. The other ${burned} burned.`;
  }
  if (result.outcome === "all_loyal") return `All ${loyal} stayed loyal. Everyone got their stake back.`;
  if (result.outcome === "lone_judas") return `${who} betrayed ${loyal} people and took ${took}.`;
  const lost = amount(judases.reduce((sum, v) => sum + v.delta, 0));
  if (loyal === 0) return `All ${judases.length} betrayed each other and lost ${lost}.`;
  return `${who} got caught betraying the same table and lost ${lost}.`;
}

/** Solana addresses are 32 bytes in base58. Anything else never becomes a link. */
export const isAddress = (s: string | null): s is string => s !== null && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export async function sealOf(table: string, player: string, vote: Vote, nonce: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${table}:${player}:${vote}:${nonce}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type SealCheck = { player: string; vote: Vote; seal: string | null; state: "match" | "mismatch" | "no_vote" };

/** Recomputes every seal from the revealed votes. A vote without a published seal is a mismatch. */
export function checkSeals(table: Pick<Table, "id" | "sealed">, result: Result): Promise<SealCheck[]> {
  return Promise.all(
    result.votes.map(async ({ player, vote, nonce }): Promise<SealCheck> => {
      const seal = table.sealed.find((s) => s.player === player)?.seal ?? null;
      if (nonce === null) return { player, vote, seal, state: seal === null ? "no_vote" : "mismatch" };
      return { player, vote, seal, state: (await sealOf(table.id, player, vote, nonce)) === seal ? "match" : "mismatch" };
    }),
  );
}
