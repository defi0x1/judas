# API

JSON over HTTP on one port. The web app polls: the lobby every 2 s, a table every 1 s.
Times are Unix milliseconds. Amounts are whole play $JUDAS.
Signed-in calls send `Authorization: Bearer <token>`.
Errors are `{"error": "sentence for the player"}` with a 4xx status, or 503 when the server is full.

| Call | Body | Returns |
|---|---|---|
| `POST /api/challenge` | `{"wallet": "<address>"}` | `{"nonce": "...", "message": "...", "new": true}`: the text to sign, good for 5 minutes |
| `POST /api/login` | `{"wallet", "nonce", "signature", "name"}` | `{"token": "...", "me": Me}`: `signature` is the 64 bytes as a list of numbers. `name` is needed only when `new` is true, and it stays |
| `POST /api/logout` | | `{}` |
| `GET /api/me` | | `Me` |
| `GET /api/lobby` | | `Lobby` |
| `GET /api/tables/:id` | | `Table` (token optional, fills `my_vote`) |
| `POST /api/quick` | | `Table`: sits you at an open public table, or opens one |
| `POST /api/tables` | | `Table`: opens a friends table, reachable only by its link, and sits you |
| `POST /api/tables/:id/sit` | | `Table` |
| `POST /api/tables/:id/leave` | | `Me`: only before the vote starts, full refund |
| `POST /api/tables/:id/vote` | `{"vote": "loyal"}` or `"betray"` | `Table`: final, cannot be changed |
| `POST /api/tables/:id/chat` | `{"text": "..."}` | `Table`: seated players, 1 to 120 characters, one per second |
| `POST /api/refill` | | `Me`: only when you cannot afford a seat and are not at a table |

```ts
type Vote = "loyal" | "betray";
type Player = { id: string; name: string; bot: boolean };

type Me = Player & {
  wallet: string | null;       // only ever shown to its owner
  balance: number;
  table: string | null;        // regular table you are seated at (open or voting)
  final_table: string | null;  // final in progress that you must vote in
  record: Record;
};
type Record = {
  tables: number; loyal: number; steals: number; caught: number;
  net: number;        // all time winnings minus losses
  day_net: number; day_tables: number;  // since the last final
};

type Lobby = {
  now: number;
  config: {
    seats: number; stake: number; vote_secs: number; start_balance: number;
    final_seats: number; final_vote_secs: number; final_min_tables: number;
    mint: string | null;        // the coin's address once launched
    team_wallet: string | null; // where creator fees go
  };
  chest: number; burned: number; chest_seed: number; // chest_seed: what the team put in when the game was created
  next_final: number;                 // time of the next final
  final_table: string | null;         // final being voted on right now
  last_final: string | null;          // table id of the last finished final
  tables: TableCard[];                // public, open first, then voting
  recent: TableCard[];                // up to 12 finished public tables, newest first
  contenders: (Player & { day_net: number; day_tables: number; qualified: boolean })[]; // up to 20, best first
  judases: (Player & Record)[];       // up to 10, most steals first
  loyalists: (Player & Record)[];     // up to 10, most loyal votes first
};
type TableCard = {
  id: string; kind: "table" | "final"; phase: "open" | "voting" | "done";
  seats: number; players: Player[]; pot: number; ends_at: number | null;
  result: Result | null;
};
type Table = TableCard & {
  now: number; private: boolean; stake: number;
  sealed: { player: string; seal: string }[];     // who has voted, and the hash of the vote
  my_vote: Vote | null;
  chat: { at: number; player: string; name: string; text: string }[];
};
type Result = {
  outcome: "all_loyal" | "lone_judas" | "judases_caught";
  votes: { player: string; vote: Vote; nonce: string | null; delta: number }[]; // delta: balance change for this table
  burned: number; to_chest: number; ended_at: number;
};
```

A player who does not vote in time counts as loyal. They have no seal and `nonce` is null, and it adds nothing to their loyal votes.

Friends tables use the same stakes but do not count towards the final, records or leaderboards.
An open table that has not filled after 15 minutes closes and refunds everyone.
If everyone at a table betrays, 25% is burned and 75% goes to the chest.
During a final its `pot` holds the chest and `lobby.chest` starts again from 0. If fewer players than seats qualify, or the chest is empty, there is no final and everything rolls over.
Names are 2 to 16 characters and unique, ignoring case.

## Signing in

The wallet signs the text from `/api/challenge` exactly as sent. It follows Sign In With Solana, so wallets can warn when the site in the text is not the site in the browser. The server checks the ed25519 signature. A nonce works once.
A refused name can be sent again with the same signature. `410` means the text has expired.
Each wallet is one player with one session: signing in elsewhere ends the old one.

## Checking a seal

When a vote is cast the server publishes `seal = sha256("<table id>:<player id>:<vote>:<nonce>")` in lowercase hex.
The nonce is revealed with the votes, so anyone can recompute the hash and see that the vote was not changed.
This does not stop the server from *reading* a vote early.
