<p align="center"><img src="docs/images/banner.png" alt="JUDAS. Five seats. One secret vote. Somebody is lying."></p>

<p align="center">
  <b>The live betrayal game behind the coin $JUDAS.</b><br>
  <a href="README.vi.md">Tiếng Việt</a> |
  <a href="#play-it-in-2-minutes">Play it</a> |
  <a href="#what-it-looks-like">Screens</a> |
  <a href="#architecture">Architecture</a> |
  <a href="docs/LAUNCH.md">Launch plan</a> |
  <a href="docs/API.md">API</a>
</p>

Sit down with four strangers. Promise them everything. Then vote in secret: **loyal** or **betray**. Every table ends in a story worth posting.

![Five friends promise loyalty, vote, and the cards turn: Peter is the Judas](docs/images/reveal.gif)

> **Free to play.** You connect a Solana wallet to sign in, and play with free play $JUDAS. No real money, no transactions, and no coin yet.

## The rules in 20 seconds

Everyone puts in 1,000 $JUDAS. You have 45 seconds to talk and vote. A vote is final.

| What happens | Who gets paid | How often* |
|---|---|---:|
| **Nobody betrays** | Everyone gets their stake back | 22% |
| **One Judas** | Judas takes half of everyone else's stake: **+2,000** | 39% |
| **Two or more** | Judases lose everything. Half goes to the loyal, a quarter is burned, a quarter goes into the chest | 38% |

*\*In theory, if all five players calculate perfectly. Your friends will not.*

Say nothing and you count as loyal, which is exactly what a Judas hopes for.

**30 pieces of silver.** Caught Judases fill the chest. Once a day the **13 best players** vote over all of it, with no stake and everybody watching. One Judas takes half. Two or more, and the loyal split half. The rest always burns. To qualify, play 3 public tables that day. If fewer than 13 qualify, the chest rolls over.

## What it looks like

**The lobby.** Winners across the top, the chest and tonight's 13 in the middle, the coin and the rankings on the right.

![The lobby](docs/images/lobby.png)

**Just revealed.** Every finished table becomes a post, with the villain's face on it.

![The feed of finished tables](docs/images/feed.png)

**The reveal.** Cards turn one by one. The Judas's candle burns red.

![A table after the reveal](docs/images/table.png)

**On a phone.** Everything works at 375 pixels wide.

![The lobby, the wallet dialog and a table on a phone](docs/images/phone.png)

### From stranger to villain

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#160B15","primaryColor":"#21121F","primaryTextColor":"#E3E1EA","primaryBorderColor":"#80607A","lineColor":"#A08FA0","edgeLabelBackground":"#160B15"}}}%%
flowchart LR
    A[Open the lobby] --> B[Take a seat<br>or open a friends table]
    B --> C[Connect wallet<br>and pick a name]
    C --> D[Talk]
    D --> E{Secret vote}
    E --> F[Cards turn]
    F --> G[Share on X]
    F --> H[Play again]
    F --> I[Climb to tonight's 13]
    classDef gold fill:#FFB547,stroke:#FFB547,color:#160B15
    classDef red fill:#FF4D5E,stroke:#FF4D5E,color:#160B15
    class B,H gold
    class E red
```

## At home for pump.fun traders

If you know pump.fun, you already know where everything is. Only the mood is different: candlelight instead of neon green.

| Same habits | Our own |
|---|---|
| Logo and links on top, one bright button at the right | Night wine and candle amber instead of black and green |
| A strip of winners with **+amounts** | The strip shows people who got away with betrayal |
| A feed in the middle, small panels on the right | One long table where everyone sits facing you |
| Dense cards, rounded corners, short words | Faces drawn from each player's id, so everyone is recognisable |
| Buy link, market cap and 24h volume for the coin | Red only ever means betrayal or loss. Blue only ever means loyal |

![Colours, buttons and typeface](docs/images/theme.png)

JUDAS is not made by or connected with pump.fun.

## Play it in 2 minutes

You need macOS or Linux, [Rust](https://rustup.rs) 1.88 or newer, [Node.js](https://nodejs.org) 22 or newer, and a browser with a Solana wallet such as [Phantom](https://phantom.com/download).

```sh
git clone https://github.com/defi0x1/judas.git
cd judas
(cd web && npm ci && npm run build)
CHEST_SEED=5000 FINAL_EVERY_MIN=10 FINAL_AT_MIN=0 cargo run --release
```

Open <http://127.0.0.1:8787> and press **Take a seat**. Bots fill the empty chairs and always carry a `bot` tag. This command runs a final every 10 minutes. Leave the three settings out for one final a day.

## Signing in with a wallet

![The connect wallet dialog](docs/images/connect.png)

Any Solana wallet that follows the Wallet Standard shows up by itself. On a phone, a button opens the page inside Phantom.

- **You sign a message, never a transaction.** It cannot move money and costs nothing.
- **One wallet is one player.** Your name and record come back on any device.
- **Your address stays private.** Only you see it. The server stores it next to your name.
- **JUDAS never asks for a private key or a recovery phrase.** Anyone who does is a thief.

**Why not "Sign in with pump.fun"?** We looked, and pump.fun offers no sign-in for other sites. Its [developer API](https://docs.pump.fun/) is read-only.

## Architecture

One Rust program runs the rules, the API and the website. There is no database and no blockchain call.

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#160B15","primaryColor":"#21121F","primaryTextColor":"#E3E1EA","primaryBorderColor":"#80607A","lineColor":"#A08FA0","clusterBkg":"#1B0E1A","clusterBorder":"#3B2437","titleColor":"#E3E1EA","edgeLabelBackground":"#160B15"}}}%%
flowchart TB
    subgraph browser [Player's browser]
        W[Solana wallet]
        UI[Website<br>React, TypeScript]
    end
    subgraph server [One Rust program]
        API[server.rs<br>JSON API and website files]
        AUTH[wallet.rs<br>checks signatures]
        GAME[game.rs<br>tables, final, bots]
        RULES[rules.rs<br>who gets paid]
        CLOCK[main.rs<br>clock, 4 times a second]
    end
    FILE[(judas.json)]
    DEX[DexScreener<br>price and volume]

    W -- signs a text --> UI
    UI -- "votes, chat, lobby" --> API
    API --> AUTH
    API --> GAME
    GAME --> RULES
    CLOCK -- ends votes, starts finals --> GAME
    CLOCK -- saves every second --> FILE
    UI -. after launch .-> DEX

    classDef gold fill:#FFB547,stroke:#FFB547,color:#160B15
    classDef blue fill:#7DB2FF,stroke:#7DB2FF,color:#160B15
    class GAME,RULES gold
    class W,AUTH blue
```

### One round, step by step

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#160B15","primaryColor":"#21121F","primaryTextColor":"#E3E1EA","primaryBorderColor":"#80607A","lineColor":"#A08FA0","actorBkg":"#21121F","actorTextColor":"#E3E1EA","actorBorder":"#80607A","actorLineColor":"#80607A","signalColor":"#917C95","signalTextColor":"#917C95","noteBkgColor":"#FFB547","noteTextColor":"#160B15","noteBorderColor":"#FFB547","labelBoxBkgColor":"#21121F","labelTextColor":"#E3E1EA"}}}%%
sequenceDiagram
    participant W as Wallet
    participant P as Player
    participant S as Server
    P->>S: Here is my address
    S-->>P: Sign this text, good for 5 minutes
    P->>W: Sign
    W-->>P: Signature
    P->>S: Signature and name
    S-->>P: You are in
    P->>S: Take a seat (1,000 leaves the balance)
    Note over S: Five seats taken, 45 seconds start
    P->>S: Betray
    S-->>P: Sealed. Everyone sees the hash, nobody sees the vote
    Note over S: All voted, or time is up
    S-->>P: Votes, secrets behind the hashes, payouts
    P->>P: Browser recomputes every hash
```

### Where to look

| File | Job |
|---|---|
| `src/rules.rs` | Payouts. Pure functions |
| `src/game.rs` | Tables, players, the final, bots |
| `src/wallet.rs` | Sign-in with a wallet |
| `src/server.rs` | The JSON API, described in [docs/API.md](docs/API.md) |
| `src/main.rs` | Settings, clock, saving |
| `web/src` | The website. `Scene.tsx` draws the long table |

## Where the money goes

Two flows that never touch:

| Flow | From | To |
|---|---|---|
| **Table** | Players' $JUDAS | Winners, the burn and the chest. **The team takes nothing** |
| **Creator fee** | Trading of the coin on pump.fun, after launch | The team. This is its revenue, from a wallet shown on the site |

The burn makes a good show. In this version it burns play $JUDAS only and does nothing to the coin.

## Can the house cheat?

Each vote is sealed with a SHA-256 hash the moment it is cast. The secret behind the hash is shown at the reveal, and the page checks it in your browser. So **a changed vote would show**.

What this does **not** prove: the server can still read votes early. You have to trust whoever runs it. Real stakes would need on-chain voting.

## Settings

All optional, set as environment variables.

| Name | Default | Meaning |
|---|---|---|
| `SITE_URL` | `http://127.0.0.1:8787` | The public address of the site. **Set it when you go online**, or wallets may warn that the site does not match |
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
cargo test                   # rules, game, sign-in and API
cd web && npm test           # website logic
```

With `npm run dev`, set `SITE_URL` to the address Vite prints. One test plays six hours of bot games and checks that not a single coin appears or disappears.

## Known limits

- **A wallet is free to make, so one person can still hold several seats.** Friends tables do not rank for this reason. After launch, the fix is to require some $JUDAS in the wallet for the final. That is not built, because the coin does not exist yet.
- **No rate limit.** Put a proxy that limits requests and adds HTTPS in front of it before going public.
- **One server.** Stopping it normally loses nothing. A crash loses up to a second of play, and a vote cast in that second can be cast again.

## Before real money

This is a game with a prize pool, so rules on gambling and lotteries may apply. Get legal advice where you live before adding real stakes or giving seats to coin holders. See the [launch plan](docs/LAUNCH.md).

Nothing here is financial advice. Most new memecoins go to zero.
