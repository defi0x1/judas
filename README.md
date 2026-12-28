# JUDAS

**Five seats. One secret vote. Somebody is lying.**

JUDAS is the live betrayal game behind the coin **$JUDAS**. Sit down with four strangers, promise them everything, then vote in secret: **loyal** or **betray**. Every table ends in a story worth posting.

[Tiếng Việt](README.vi.md) | [Launch plan](docs/LAUNCH.md) | [API](docs/API.md)

![The lobby](docs/images/lobby.png)

> **Free to play.** This version uses play $JUDAS. There is no wallet, no real money and no coin yet.

## Take a seat in 2 minutes

You need macOS or Linux, [Rust](https://rustup.rs) 1.88 or newer and [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone git@github.com:defi0x1/judas.git
cd judas
(cd web && npm ci && npm run build)
cargo run --release
```

Open <http://127.0.0.1:8787>, pick a name and press **Take a seat**. Bots fill the empty chairs, so you never wait long. They always carry a `bot` tag.

**In a hurry to see the final?** This runs one every 10 minutes:

```sh
CHEST_SEED=5000 FINAL_EVERY_MIN=10 FINAL_AT_MIN=0 cargo run --release
```

## The rules

Everyone puts in 1,000 $JUDAS. You have 45 seconds to talk and vote. A vote is final.

| What happens | Who gets paid | How often* |
|---|---|---:|
| **Nobody betrays** | Everyone gets their stake back | 22% |
| **One Judas** | Judas takes half of everyone else's stake: **+2,000** | 39% |
| **Two or more** | Judases lose everything. Half goes to the loyal, a quarter is burned, a quarter goes into the chest | 38% |

*\*In theory, if all five players calculate perfectly. Your friends will not.*

Say nothing and you count as loyal, which is exactly what a Judas hopes for.

### 30 pieces of silver

Caught Judases fill the chest. Once a day the **13 best players** sit down together and play for all of it. No stake, one vote, everybody watching.

- Nobody betrays: the whole chest burns.
- One Judas: takes half. The rest burns.
- Two or more: the loyal split half. The rest burns.

To qualify, play at least 3 public tables that day and finish in the top 13 by winnings. If fewer than 13 qualify, the chest and the standings roll over.

![A table at the reveal](docs/images/table.png)

## Where the money goes

Two flows that never touch:

| Flow | From | To |
|---|---|---|
| **Table** | Players' $JUDAS | Winners, the burn and the chest. **The team takes nothing** |
| **Creator fee** | Trading of the coin on pump.fun, after launch | The team. This is its revenue, from a wallet shown on the site |

The burn makes a good show. It is small next to the supply, so do not expect it to move the price.

## Why people come back

- **One line explains it.** "Five seats, one secret vote, who is Judas?"
- **Every reveal is content.** A villain, a victim and a share button.
- **Reputation sticks.** Biggest Judases and Most loyal are public.
- **There is a daily deadline.** Miss tonight's 13 and you wait until tomorrow.
- **Friends tables.** Send one link and find out who your friends are. These do not count for rankings.

## Can the house cheat?

Each vote is sealed with a SHA-256 hash the moment it is cast. The secret behind the hash is shown at the reveal, and the page checks it in your browser. So **a changed vote would show**.

What this does **not** prove: the server can still read votes early. You have to trust whoever runs it. Real stakes would need on-chain voting.

## How it works

```mermaid
flowchart LR
    P[Browser, TypeScript] -- "votes and chat" --> S[Rust server]
    S -- "tables and lobby" --> P
    S --> R[rules.rs: who gets paid]
    S --> F[(data/judas.json)]
    T[Clock, 4 times a second] --> S
```

One Rust program runs the rules, the API and the website. Everything lives in memory and is saved to one file every second.

| File | Job |
|---|---|
| `src/rules.rs` | Payouts. Pure functions |
| `src/game.rs` | Tables, players, the final, bots |
| `src/server.rs` | The JSON API |
| `src/main.rs` | Settings, saving, startup |
| `web/src` | The website |

## Settings

All optional, set as environment variables.

| Name | Default | Meaning |
|---|---|---|
| `JUDAS_MINT` | none | The coin's address. Turns on the buy link and live market numbers |
| `TEAM_WALLET` | none | Shown on the site as the wallet that receives creator fees |
| `CHEST_SEED` | `0` | Play $JUDAS in the chest when a new game starts |
| `BOTS` | `1` | `0` removes bots from play |
| `VOTE_SECS` | `45` | Time to vote at a table |
| `FINAL_VOTE_SECS` | `60` | Time to vote in the final |
| `FINAL_EVERY_MIN` | `1440` | Minutes between finals |
| `FINAL_AT_MIN` | `840` | When the final starts, in minutes after midnight UTC. 840 is 14:00 UTC, 21:00 in Vietnam |
| `ADDR` | `127.0.0.1:8787` | Where the server listens |
| `DATA_DIR` | `data` | Where the game is saved |
| `WEB_DIR` | `web/dist` | The built website |

Delete `data/` to start a new game.

## Working on it

```sh
cargo run                    # server on :8787
cd web && npm run dev        # website with live reload, talks to the server
cargo test                   # rules, game and API
cd web && npm test           # website logic
```

One test plays six hours of bot games and checks that not a single coin appears or disappears.

## Known limits

- **One person can open several accounts.** Friends tables do not rank for this reason, but public tables can still be gamed. Real prizes need a stronger check.
- **No rate limit on sign-ups.** Put a proxy that limits requests and adds HTTPS in front of it before going public.
- **One server.** Stopping it normally loses nothing. A crash loses up to a second of play, and a vote cast in that second can be cast again.

## Before real money

This is a game with a prize pool, so rules on gambling and lotteries may apply. Get legal advice where you live before adding real stakes or giving seats to coin holders. See the [launch plan](docs/LAUNCH.md).

Nothing here is financial advice. Most new memecoins go to zero.
