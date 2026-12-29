# JUDAS

A betrayal game for the coin $JUDAS on Solana. Five players stake, talk and vote in secret. A lone betrayer takes half of every other stake.

[Tiếng Việt](README.vi.md) | [API](docs/API.md) | [Launch plan](docs/LAUNCH.md)

![Lobby](docs/images/lobby.png)

> Free to play with play $JUDAS. No real money, no transactions. The coin has not launched.

## Rules

Five players each stake 1,000 $JUDAS and have 45 seconds to vote loyal or betray. Votes are final. No vote counts as loyal.

| Votes | Betrayers | Loyal players |
|---|---|---|
| All loyal | None | Stake returned |
| One betrays | +2,000 | −500 each |
| Two or more betray | −1,000 each | Share 50% of the lost stakes |

When two or more betray, another 25% of the lost stakes is burned and 25% goes to the final chest.

**Daily final.** The top 13 players with at least 3 public tables vote over the chest without a stake. A lone betrayer takes half. If two or more betray, loyal players split half. The rest is burned.

![A table after the reveal](docs/images/table.png)

## Run

Requires macOS or Linux, Rust 1.88+, Node.js 22+ and a Solana wallet such as Phantom.

```sh
git clone https://github.com/defi0x1/judas.git
cd judas
(cd web && npm ci && npm run build)
cargo run --release
```

Open <http://127.0.0.1:8787>. Bots fill empty seats and are labelled.

## Architecture

```mermaid
%%{init: {"theme":"neutral"}}%%
flowchart LR
    W[Solana wallet] -- signed message --> UI[Web app<br>React, TypeScript]
    UI -- JSON API --> S[server.rs]
    subgraph Rust
        S --> A[wallet.rs<br>sign-in]
        S --> G[game.rs<br>tables, final, bots]
        G --> R[rules.rs<br>payouts]
        M[main.rs<br>clock, saving] --> G
    end
    M --> F[(judas.json)]
```

One Rust process serves the game, the API and the website. State is held in memory and saved to one file every second.

- **Sign-in:** the wallet signs a message, never a transaction. Addresses are not shown to other players.
- **Vote integrity:** each vote is published as a SHA-256 hash when cast and checked in the browser at the reveal. The server can still read votes early.
- **Money:** the team takes nothing from tables. After launch, its revenue is the pump.fun creator fee.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `SITE_URL` | `http://127.0.0.1:8787` | Public address, named in the sign-in message. Set it when hosting |
| `ADDR` | `127.0.0.1:8787` | Listen address |
| `JUDAS_MINT` | none | Coin address. Enables the buy link and market data |
| `TEAM_WALLET` | none | Creator fee wallet shown on the site |
| `CHEST_SEED` | `0` | Chest at the start of a new game |
| `BOTS` | `1` | `0` disables bots |
| `VOTE_SECS`, `FINAL_VOTE_SECS` | `45`, `60` | Voting time |
| `FINAL_EVERY_MIN`, `FINAL_AT_MIN` | `1440`, `840` | Final interval, and start in minutes after midnight UTC |
| `DATA_DIR`, `WEB_DIR` | `data`, `web/dist` | Save file and built website |

To see a final quickly, run with `CHEST_SEED=5000 FINAL_EVERY_MIN=10 FINAL_AT_MIN=0`.

## Known limits

- One person can hold several seats with several wallets.
- There is no rate limiting. Use a proxy with HTTPS and request limits in public.
- A crash can lose up to one second of play.
- Real stakes would need on-chain voting, an audit and legal advice on gambling.

## Tests

```sh
cargo test
cd web && npm test
```

JUDAS is not affiliated with pump.fun. Nothing here is financial advice.
