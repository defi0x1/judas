// Types follow docs/API.md word for word.
export type Vote = "loyal" | "betray";
export type Player = { id: string; name: string; bot: boolean };

export type Me = Player & {
  wallet: string | null; // only ever shown to its owner
  balance: number;
  table: string | null; // regular table you are seated at (open or voting)
  final_table: string | null; // final in progress that you must vote in
  record: Record;
};
export type Record = {
  tables: number; loyal: number; steals: number; caught: number;
  net: number; // all time winnings minus losses
  day_net: number; day_tables: number; // since the last final
};

export type Lobby = {
  now: number;
  config: {
    seats: number; stake: number; vote_secs: number; start_balance: number;
    final_seats: number; final_vote_secs: number; final_min_tables: number;
    mint: string | null; // the coin's address once launched
    team_wallet: string | null; // where creator fees go
  };
  chest: number; burned: number; chest_seed: number;
  next_final: number; // time of the next final
  final_table: string | null; // final being voted on right now
  last_final: string | null; // table id of the last finished final
  tables: TableCard[]; // public, open first, then voting
  recent: TableCard[]; // up to 12 finished public tables, newest first
  contenders: (Player & { day_net: number; day_tables: number; qualified: boolean })[]; // up to 20, best first
  judases: (Player & Record)[]; // up to 10, most steals first
  loyalists: (Player & Record)[]; // up to 10, most loyal votes first
};
export type TableCard = {
  id: string; kind: "table" | "final"; phase: "open" | "voting" | "done";
  seats: number; players: Player[]; pot: number; ends_at: number | null;
  result: Result | null;
};
export type Table = TableCard & {
  now: number; private: boolean; stake: number;
  sealed: { player: string; seal: string }[]; // who has voted, and the hash of the vote
  my_vote: Vote | null;
  chat: { at: number; player: string; name: string; text: string }[];
};
export type Result = {
  outcome: "all_loyal" | "lone_judas" | "judases_caught";
  votes: { player: string; vote: Vote; nonce: string | null; delta: number }[]; // delta: balance change for this table
  burned: number; to_chest: number; ended_at: number;
};

export type Challenge = { nonce: string; message: string; new: boolean };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The server could not be reached, as opposed to the server saying no. */
    readonly offline: boolean,
  ) {
    super(message);
  }
}

const TOKEN_KEY = "judas.token";
let token = localStorage.getItem(TOKEN_KEY);
let onSignedOut = () => {};

export const getToken = () => token;
export function setToken(next: string | null) {
  token = next;
  if (next === null) localStorage.removeItem(TOKEN_KEY);
  else localStorage.setItem(TOKEN_KEY, next);
}
/** Called when the server rejects the stored token. */
export function whenSignedOut(callback: () => void) {
  onSignedOut = callback;
}

async function call<T>(method: "GET" | "POST", path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const offline = (status: number) => new ApiError("Can't reach the server. Try again in a moment.", status, true);
  const sent = token;
  const headers: { [name: string]: string } = {};
  if (sent) headers.Authorization = `Bearer ${sent}`;
  if (body) headers["Content-Type"] = "application/json";
  const timeout = AbortSignal.timeout(10_000);

  let status = 0;
  let json: unknown = null;
  try {
    const res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    status = res.status;
    json = await res.json();
  } catch {
    if (status !== 401) throw offline(status);
  }
  if (status >= 200 && status < 300) return json as T;

  if (status === 401 && sent && sent === token) {
    setToken(null);
    onSignedOut();
  }
  const message = (json as { error?: unknown } | null)?.error;
  if (typeof message === "string") throw new ApiError(message, status, false);
  if (status >= 500) throw offline(status);
  throw new ApiError("That didn't work. Try again.", status, false);
}

export const api = {
  challenge: (wallet: string) => call<Challenge>("POST", "/challenge", { wallet }),
  login: (body: { wallet: string; nonce: string; signature: number[]; name?: string }) =>
    call<{ token: string; me: Me }>("POST", "/login", body),
  logout: () => call<object>("POST", "/logout"),
  me: (signal: AbortSignal) => call<Me>("GET", "/me", undefined, signal),
  lobby: (signal: AbortSignal) => call<Lobby>("GET", "/lobby", undefined, signal),
  table: (id: string, signal: AbortSignal) => call<Table>("GET", `/tables/${id}`, undefined, signal),
  quick: () => call<Table>("POST", "/quick"),
  openFriends: () => call<Table>("POST", "/tables"),
  sit: (id: string) => call<Table>("POST", `/tables/${id}/sit`),
  leave: (id: string) => call<Me>("POST", `/tables/${id}/leave`),
  vote: (id: string, vote: Vote) => call<Table>("POST", `/tables/${id}/vote`, { vote }),
  chat: (id: string, text: string) => call<Table>("POST", `/tables/${id}/chat`, { text }),
  refill: () => call<Me>("POST", "/refill"),
};
