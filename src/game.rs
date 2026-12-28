//! The whole game in memory. Every method takes the time, so tests never wait.

use std::collections::{BTreeMap, HashMap, HashSet};

use axum::http::StatusCode;
use rand::{Rng, RngCore, seq::IndexedRandom};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::rules::{Outcome, Payout, Vote, settle_final, settle_table};

pub const FILL_LIMIT_MS: u64 = 15 * 60_000;
const DONE_TABLES_KEPT: usize = 300;
const CHAT_KEPT: usize = 50;
const MAX_PLAYERS: usize = 100_000;
const BOT_STEP_MS: u64 = 1_500;
/// Unicode calls these letters, but they show as nothing.
const BLANK: [char; 4] = ['\u{115f}', '\u{1160}', '\u{3164}', '\u{ffa0}'];

const BOTS: [&str; 16] = [
    "paperhandz",
    "exit_liquidity",
    "wen_silver",
    "jeet_mcjeet",
    "loyal_larry",
    "ser_trustme",
    "bagholder_bob",
    "kiss_of_death",
    "thirty_coins",
    "not_judas",
    "probably_judas",
    "diamond_dana",
    "rug_enjoyer",
    "alpha_leaker",
    "gm_betrayer",
    "honest_abe",
];
const BOT_LINES: [&str; 8] = [
    "all loyal, easy, nobody be weird",
    "i have never betrayed anyone (today)",
    "watching you, seat one",
    "if we all hold we all eat",
    "someone here is lying",
    "trust me ser",
    "loyal. screenshot this",
    "why is everyone so quiet",
];

#[derive(Clone, Debug)]
pub struct Config {
    pub seats: usize,
    pub stake: u64,
    pub vote_ms: u64,
    pub start_balance: u64,
    pub final_seats: usize,
    pub final_vote_ms: u64,
    pub final_min_tables: u64,
    pub final_every_ms: u64,
    /// When in each period the final starts, counted from midnight UTC.
    pub final_offset_ms: u64,
    pub chest_seed: u64,
    pub bots: bool,
    /// The public address of the site. Wallets show it when they ask for a signature.
    pub site_url: String,
    pub mint: Option<String>,
    pub team_wallet: Option<String>,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            seats: 5,
            stake: 1_000,
            vote_ms: 45_000,
            start_balance: 10_000,
            final_seats: 13,
            final_vote_ms: 60_000,
            final_min_tables: 3,
            final_every_ms: 24 * 3_600_000,
            final_offset_ms: 14 * 3_600_000,
            chest_seed: 0,
            bots: true,
            site_url: "http://127.0.0.1:8787".into(),
            mint: None,
            team_wallet: None,
        }
    }
}

impl Config {
    pub fn final_after(&self, now: u64) -> u64 {
        let mut t = now - now % self.final_every_ms + self.final_offset_ms % self.final_every_ms;
        while t <= now {
            t += self.final_every_ms;
        }
        t
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct Fault(pub StatusCode, pub &'static str);
type Res<T> = Result<T, Fault>;

fn bad<T>(message: &'static str) -> Res<T> {
    Err(Fault(StatusCode::BAD_REQUEST, message))
}

pub const NO_PLAYER: Fault = Fault(
    StatusCode::UNAUTHORIZED,
    "Connect your wallet to take a seat.",
);
pub const NO_TABLE: Fault = Fault(
    StatusCode::NOT_FOUND,
    "This table does not exist or has closed.",
);

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Record {
    pub tables: u64,
    pub loyal: u64,
    pub steals: u64,
    pub caught: u64,
    pub net: i64,
    pub day_net: i64,
    pub day_tables: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Player {
    pub id: String,
    pub name: String,
    pub bot: bool,
    /// Shown only to its owner: it would tie a public record to someone's money.
    #[serde(default)]
    pub wallet: Option<String>,
    pub balance: u64,
    /// The regular table this player sits at, until it is settled.
    pub table: Option<String>,
    pub record: Record,
    last_chat: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Table,
    Final,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Open,
    Voting,
    Done,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Ballot {
    pub vote: Vote,
    pub nonce: String,
    pub seal: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ChatLine {
    pub at: u64,
    pub player: String,
    pub name: String,
    pub text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Revealed {
    pub player: String,
    pub vote: Vote,
    pub nonce: Option<String>,
    pub delta: i64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct TableResult {
    pub outcome: Outcome,
    pub votes: Vec<Revealed>,
    pub burned: u64,
    pub to_chest: u64,
    pub ended_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Table {
    pub id: String,
    pub kind: Kind,
    pub private: bool,
    pub seats: usize,
    pub stake: u64,
    pub pot: u64,
    pub opened_at: u64,
    pub ends_at: Option<u64>,
    pub players: Vec<String>,
    pub ballots: HashMap<String, Ballot>,
    pub chat: Vec<ChatLine>,
    pub result: Option<TableResult>,
}

impl Table {
    pub fn phase(&self) -> Phase {
        match (&self.result, self.ends_at) {
            (Some(_), _) => Phase::Done,
            (None, Some(_)) => Phase::Voting,
            (None, None) => Phase::Open,
        }
    }
}

#[derive(Default, Serialize, Deserialize)]
pub struct Game {
    #[serde(skip)]
    pub config: Config,
    pub players: HashMap<String, Player>,
    /// sha256 of the login token to player id.
    tokens: HashMap<String, String>,
    pub tables: BTreeMap<String, Table>,
    pub chest: u64,
    pub burned: u64,
    /// Every play $JUDAS ever handed out. Must equal balances + pots + chest + burned.
    pub issued: u64,
    pub next_final: u64,
    pub final_table: Option<String>,
    pub last_final: Option<String>,
    last_bot_step: u64,
}

pub fn sha_hex(text: &str) -> String {
    hex(&Sha256::digest(text.as_bytes()))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// `rand::rng()` is a cryptographically secure generator seeded by the operating system.
pub fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0; bytes];
    rand::rng().fill_bytes(&mut buf);
    hex(&buf)
}

pub fn seal(table: &str, player: &str, vote: Vote, nonce: &str) -> String {
    let vote = match vote {
        Vote::Loyal => "loyal",
        Vote::Betray => "betray",
    };
    sha_hex(&format!("{table}:{player}:{vote}:{nonce}"))
}

impl Game {
    pub fn new(config: Config, now: u64) -> Self {
        let mut game = Game {
            chest: config.chest_seed,
            issued: config.chest_seed,
            ..Game::default()
        };
        game.start(config, now);
        game
    }

    /// Applies the current settings, to a new game or to one loaded from disk.
    pub fn start(&mut self, config: Config, now: u64) {
        self.config = config;
        // A final that came due while the server was off starts on the first tick.
        if self.next_final == 0 || self.next_final > now {
            self.next_final = self.config.final_after(now);
        }
        if self.config.bots && !self.players.values().any(|p| p.bot) {
            for name in BOTS {
                self.add_player(name.into(), true);
            }
        }
    }

    /// The player who signs in with this wallet, if it has been here before.
    pub fn wallet_player(&self, wallet: &str) -> Option<&Player> {
        self.players
            .values()
            .find(|p| p.wallet.as_deref() == Some(wallet))
    }

    /// Signs in a wallet whose signature has been checked. A new wallet needs a name, which it keeps.
    pub fn login(&mut self, wallet: &str, name: Option<&str>) -> Res<(String, String)> {
        let id = match self.wallet_player(wallet) {
            Some(p) => p.id.clone(),
            None => self.join(wallet, name.unwrap_or_default())?,
        };
        // One session per wallet: signing in somewhere else ends the old one.
        self.logout(&id);
        let token = random_hex(32);
        self.tokens.insert(sha_hex(&token), id.clone());
        Ok((token, id))
    }

    pub fn logout(&mut self, player: &str) {
        self.tokens.retain(|_, id| id != player);
    }

    fn join(&mut self, wallet: &str, name: &str) -> Res<String> {
        let name = name.trim();
        if !(2..=16).contains(&name.chars().count())
            || !name
                .chars()
                .all(|c| (c.is_alphanumeric() && !BLANK.contains(&c)) || "_-. ".contains(c))
        {
            return bad("Use 2 to 16 letters, numbers, spaces, dots, dashes or underscores.");
        }
        let lower = name.to_lowercase();
        if self
            .players
            .values()
            .any(|p| p.name.to_lowercase() == lower)
        {
            return Err(Fault(
                StatusCode::CONFLICT,
                "That name is taken. Try another.",
            ));
        }
        if self.players.len() >= MAX_PLAYERS {
            self.drop_unused_players();
        }
        if self.players.len() >= MAX_PLAYERS {
            return Err(Fault(
                StatusCode::SERVICE_UNAVAILABLE,
                "The house is full. Try again later.",
            ));
        }
        let id = self.add_player(name.into(), false);
        self.players.get_mut(&id).unwrap().wallet = Some(wallet.into());
        Ok(id)
    }

    /// Makes room when the house is full: accounts that never played go first.
    fn drop_unused_players(&mut self) {
        let start = self.config.start_balance;
        let named: HashSet<&String> = self.tables.values().flat_map(|t| &t.players).collect();
        self.players.retain(|id, p| {
            let unused =
                !p.bot && p.record.tables == 0 && p.balance == start && !named.contains(id);
            self.issued -= if unused { start } else { 0 };
            !unused
        });
        self.tokens.retain(|_, id| self.players.contains_key(id));
    }

    fn add_player(&mut self, name: String, bot: bool) -> String {
        let id = random_hex(8);
        self.issued += self.config.start_balance;
        self.players.insert(
            id.clone(),
            Player {
                id: id.clone(),
                name,
                bot,
                wallet: None,
                balance: self.config.start_balance,
                table: None,
                record: Record::default(),
                last_chat: 0,
            },
        );
        id
    }

    pub fn who(&self, token: &str) -> Res<String> {
        self.tokens.get(&sha_hex(token)).cloned().ok_or(NO_PLAYER)
    }

    pub fn quick(&mut self, player: &str, now: u64) -> Res<String> {
        let open = self
            .tables
            .values()
            .filter(|t| t.phase() == Phase::Open && !t.private)
            .min_by_key(|t| (t.opened_at, t.id.clone()))
            .map(|t| t.id.clone());
        match open {
            Some(id) => self.sit(player, &id, now).map(|()| id),
            None => self.open(player, false, now),
        }
    }

    pub fn open(&mut self, player: &str, private: bool, now: u64) -> Res<String> {
        self.can_sit(player, self.config.stake)?;
        let id = random_hex(8);
        self.tables.insert(
            id.clone(),
            Table {
                id: id.clone(),
                kind: Kind::Table,
                private,
                seats: self.config.seats,
                stake: self.config.stake,
                pot: 0,
                opened_at: now,
                ends_at: None,
                players: vec![],
                ballots: HashMap::new(),
                chat: vec![],
                result: None,
            },
        );
        self.sit(player, &id, now)?;
        Ok(id)
    }

    fn can_sit(&self, player: &str, stake: u64) -> Res<()> {
        let p = self.players.get(player).ok_or(NO_PLAYER)?;
        if p.table.is_some() {
            return bad("You are already at a table. Finish that one first.");
        }
        if p.balance < stake {
            return bad("You do not have enough $JUDAS for a seat. Refill first.");
        }
        Ok(())
    }

    pub fn sit(&mut self, player: &str, id: &str, now: u64) -> Res<()> {
        let table = self.tables.get(id).ok_or(NO_TABLE)?;
        if table.phase() != Phase::Open {
            return bad("This table is full. Take a seat at another one.");
        }
        let stake = table.stake;
        self.can_sit(player, stake)?;
        let p = self.players.get_mut(player).unwrap();
        p.balance -= stake;
        p.table = Some(id.into());
        let table = self.tables.get_mut(id).unwrap();
        table.pot += stake;
        table.players.push(player.into());
        if table.players.len() == table.seats {
            table.ends_at = Some(now + self.config.vote_ms);
        }
        Ok(())
    }

    pub fn leave(&mut self, player: &str, id: &str) -> Res<()> {
        let table = self.tables.get_mut(id).ok_or(NO_TABLE)?;
        if !table.players.iter().any(|p| p == player) {
            return bad("You are not at this table.");
        }
        if table.phase() != Phase::Open {
            return bad("The vote has started. Nobody leaves now.");
        }
        table.players.retain(|p| p != player);
        table.pot -= table.stake;
        let (stake, empty) = (table.stake, table.players.is_empty());
        if empty {
            self.tables.remove(id);
        }
        let p = self.players.get_mut(player).unwrap();
        p.balance += stake;
        p.table = None;
        Ok(())
    }

    pub fn vote(&mut self, player: &str, id: &str, vote: Vote, now: u64) -> Res<()> {
        let table = self.tables.get_mut(id).ok_or(NO_TABLE)?;
        if !table.players.iter().any(|p| p == player) {
            return bad("You are not at this table.");
        }
        match table.phase() {
            Phase::Open => return bad("Wait until every seat is taken."),
            Phase::Voting if table.ends_at.is_some_and(|end| now < end) => {}
            _ => return bad("The vote is over."),
        }
        if table.ballots.contains_key(player) {
            return bad("Your vote is sealed. It cannot be changed.");
        }
        let nonce = random_hex(32);
        let seal = seal(id, player, vote, &nonce);
        table
            .ballots
            .insert(player.into(), Ballot { vote, nonce, seal });
        if table.ballots.len() == table.players.len() {
            self.settle(id, now);
        }
        Ok(())
    }

    pub fn chat(&mut self, player: &str, id: &str, text: &str, now: u64) -> Res<()> {
        let table = self.tables.get_mut(id).ok_or(NO_TABLE)?;
        if !table.players.iter().any(|p| p == player) {
            return bad("Only players at this table can talk.");
        }
        if table.phase() == Phase::Done {
            return bad("This table is finished.");
        }
        let text = text.trim();
        if !(1..=120).contains(&text.chars().count()) || text.chars().any(char::is_control) {
            return bad("Messages are 1 to 120 characters.");
        }
        let p = self.players.get_mut(player).unwrap();
        if now < p.last_chat + 1_000 {
            return Err(Fault(
                StatusCode::TOO_MANY_REQUESTS,
                "One message per second.",
            ));
        }
        p.last_chat = now;
        table.chat.push(ChatLine {
            at: now,
            player: player.into(),
            name: p.name.clone(),
            text: text.into(),
        });
        if table.chat.len() > CHAT_KEPT {
            table.chat.remove(0);
        }
        Ok(())
    }

    pub fn refill(&mut self, player: &str) -> Res<()> {
        let p = self.players.get_mut(player).ok_or(NO_PLAYER)?;
        if p.table.is_some() || p.balance >= self.config.stake {
            return bad("You can still afford a seat.");
        }
        self.issued += self.config.start_balance - p.balance;
        p.balance = self.config.start_balance;
        Ok(())
    }

    fn settle(&mut self, id: &str, now: u64) {
        let table = self.tables.get_mut(id).unwrap();
        let votes: Vec<Vote> = table
            .players
            .iter()
            .map(|p| table.ballots.get(p).map_or(Vote::Loyal, |b| b.vote))
            .collect();
        let is_final = table.kind == Kind::Final;
        let Payout {
            outcome,
            paid,
            burned,
            to_chest,
        } = match table.kind {
            Kind::Table => settle_table(&votes, table.stake),
            Kind::Final => settle_final(&votes, table.pot),
        };
        self.burned += burned;
        self.chest += to_chest;
        let mut revealed = Vec::with_capacity(votes.len());
        for ((player, vote), paid) in table.players.iter().zip(votes).zip(paid) {
            let ballot = table.ballots.get(player);
            let delta = paid as i64 - table.stake as i64;
            let p = self.players.get_mut(player).unwrap();
            p.balance += paid;
            if !is_final {
                p.table = None;
            }
            // Friends tables do not rank, or people would farm them with their own accounts.
            if !table.private {
                let r = &mut p.record;
                r.tables += 1;
                r.net += delta;
                match (vote, outcome) {
                    (Vote::Loyal, _) => r.loyal += u64::from(ballot.is_some()),
                    (Vote::Betray, Outcome::LoneJudas) => r.steals += 1,
                    (Vote::Betray, _) => r.caught += 1,
                }
                if !is_final {
                    r.day_net += delta;
                    r.day_tables += 1;
                }
            }
            revealed.push(Revealed {
                player: player.clone(),
                vote,
                nonce: ballot.map(|b| b.nonce.clone()),
                delta,
            });
        }
        table.result = Some(TableResult {
            outcome,
            votes: revealed,
            burned,
            to_chest,
            ended_at: now,
        });
        if is_final {
            self.final_table = None;
            self.last_final = Some(id.into());
        }
    }

    /// Players in line for the final, best first. The flag says who has played enough tables.
    pub fn contenders(&self) -> Vec<(&Player, bool)> {
        let mut list: Vec<_> = self
            .players
            .values()
            .filter(|p| p.record.day_tables > 0 && (self.config.bots || !p.bot))
            .map(|p| (p, p.record.day_tables >= self.config.final_min_tables))
            .collect();
        list.sort_by(|(a, qa), (b, qb)| {
            (qb, b.record.day_net, b.record.day_tables, &a.id).cmp(&(
                qa,
                a.record.day_net,
                a.record.day_tables,
                &b.id,
            ))
        });
        list
    }

    fn start_final(&mut self, now: u64) {
        let seats = self.config.final_seats;
        let players: Vec<String> = self
            .contenders()
            .iter()
            .filter(|(_, qualified)| *qualified)
            .take(seats)
            .map(|(p, _)| p.id.clone())
            .collect();
        // Not enough players or nothing to win: the chest and the standings roll over.
        if players.len() < seats || self.chest == 0 {
            return;
        }
        for p in self.players.values_mut() {
            p.record.day_net = 0;
            p.record.day_tables = 0;
        }
        let id = random_hex(8);
        self.tables.insert(
            id.clone(),
            Table {
                id: id.clone(),
                kind: Kind::Final,
                private: false,
                seats,
                stake: 0,
                pot: std::mem::take(&mut self.chest),
                opened_at: now,
                ends_at: Some(now + self.config.final_vote_ms),
                players,
                ballots: HashMap::new(),
                chat: vec![],
                result: None,
            },
        );
        self.final_table = Some(id);
    }

    /// Moves time forward: ends votes, closes stale tables, starts the final, moves the bots.
    pub fn tick(&mut self, now: u64) {
        let due: Vec<(String, Phase)> = self
            .tables
            .values()
            .filter(|t| match t.phase() {
                Phase::Voting => t.ends_at.is_some_and(|end| end <= now),
                Phase::Open => t.opened_at + FILL_LIMIT_MS <= now,
                Phase::Done => false,
            })
            .map(|t| (t.id.clone(), t.phase()))
            .collect();
        for (id, phase) in due {
            if phase == Phase::Voting {
                self.settle(&id, now);
            } else {
                for player in self.tables[&id].players.clone() {
                    self.leave(&player, &id).expect("seated at an open table");
                }
            }
        }
        if now >= self.next_final && self.final_table.is_none() {
            self.start_final(now);
            self.next_final = self.config.final_after(now);
        }
        if self.config.bots && now >= self.last_bot_step + BOT_STEP_MS {
            self.last_bot_step = now;
            self.move_bots(now);
        }
        self.forget_old_tables();
    }

    fn forget_old_tables(&mut self) {
        let mut done: Vec<(u64, String)> = self
            .tables
            .values()
            .filter(|t| Some(&t.id) != self.last_final.as_ref())
            .filter_map(|t| Some((t.result.as_ref()?.ended_at, t.id.clone())))
            .collect();
        done.sort_unstable();
        for (_, id) in &done[..done.len().saturating_sub(DONE_TABLES_KEPT)] {
            self.tables.remove(id);
        }
    }

    /// Bots see only what a player sees: they never look at anyone's vote.
    fn move_bots(&mut self, now: u64) {
        let mut rng = rand::rng();

        let voting: Vec<(String, String, f64)> = self
            .tables
            .values()
            .filter(|t| t.phase() == Phase::Voting)
            .flat_map(|t| {
                let betray = if t.kind == Kind::Final { 0.15 } else { 0.26 };
                t.players
                    .iter()
                    .filter(|p| self.players[*p].bot && !t.ballots.contains_key(*p))
                    .map(move |p| (t.id.clone(), p.clone(), betray))
            })
            .collect();
        for (table, bot, betray) in voting {
            // About 15 seconds of hesitation on average. A bot that never decides counts as loyal.
            if rng.random_bool(0.1) {
                let vote = if rng.random_bool(betray) {
                    Vote::Betray
                } else {
                    Vote::Loyal
                };
                let _ = self.vote(&bot, &table, vote, now);
            }
        }

        let idle: Vec<String> = self
            .players
            .values()
            .filter(|p| p.bot && p.table.is_none())
            .map(|p| p.id.clone())
            .collect();
        let public = |phase| {
            self.tables
                .values()
                .filter(|t| t.kind == Kind::Table && !t.private && t.phase() == phase)
                .count()
        };
        let wanted = public(Phase::Open) > 0 || public(Phase::Voting) < 2;
        if let Some(bot) = idle.choose(&mut rng).filter(|_| wanted) {
            let _ = self.refill(bot);
            if let Ok(table) = self.quick(bot, now)
                && rng.random_bool(0.4)
            {
                let line = BOT_LINES.choose(&mut rng).unwrap();
                let _ = self.chat(bot, &table, line, now);
            }
        }
    }

    /// Everything handed out is still somewhere: in balances, on tables, in the chest or burned.
    pub fn accounted(&self) -> u64 {
        self.players.values().map(|p| p.balance).sum::<u64>()
            + self
                .tables
                .values()
                .filter(|t| t.phase() != Phase::Done)
                .map(|t| t.pot)
                .sum::<u64>()
            + self.chest
            + self.burned
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(bots: bool) -> Game {
        let config = Config {
            bots,
            ..Config::default()
        };
        Game::new(config, 0)
    }

    fn players(g: &mut Game, n: usize) -> Vec<String> {
        (0..n)
            .map(|i| {
                let (wallet, name) = (format!("wallet {i}"), format!("player {i}"));
                g.login(&wallet, Some(&name)).unwrap().1
            })
            .collect()
    }

    fn full_table(g: &mut Game, who: &[String], private: bool, now: u64) -> String {
        let id = g.open(&who[0], private, now).unwrap();
        for p in &who[1..] {
            g.sit(p, &id, now).unwrap();
        }
        id
    }

    #[test]
    fn a_lone_judas_takes_half_of_everyone() {
        let mut g = game(false);
        let who = players(&mut g, 5);
        let id = full_table(&mut g, &who, false, 0);
        g.vote(&who[0], &id, Vote::Betray, 1).unwrap();
        assert_eq!(
            g.vote(&who[0], &id, Vote::Loyal, 2),
            bad("Your vote is sealed. It cannot be changed.")
        );
        for p in &who[1..] {
            g.vote(p, &id, Vote::Loyal, 2).unwrap();
        }
        assert_eq!(g.players[&who[0]].balance, 12_000);
        assert_eq!(g.players[&who[1]].balance, 9_500);
        assert_eq!(g.players[&who[0]].record.steals, 1);
        assert!(who.iter().all(|p| g.players[p].table.is_none()));
        for r in &g.tables[&id].result.as_ref().unwrap().votes {
            let shown = &g.tables[&id].ballots[&r.player].seal;
            assert_eq!(
                *shown,
                seal(&id, &r.player, r.vote, r.nonce.as_ref().unwrap())
            );
        }
        assert_eq!(g.accounted(), g.issued);
    }

    #[test]
    fn silence_is_loyal_but_earns_no_loyalty() {
        let mut g = game(false);
        let who = players(&mut g, 5);
        let id = full_table(&mut g, &who, false, 0);
        g.vote(&who[0], &id, Vote::Loyal, 1).unwrap();
        g.tick(44_999);
        assert_eq!(g.tables[&id].phase(), Phase::Voting);
        assert_eq!(
            g.vote(&who[1], &id, Vote::Betray, 45_000),
            bad("The vote is over.")
        );
        g.tick(45_000);
        let result = g.tables[&id].result.as_ref().unwrap();
        assert_eq!(result.outcome, Outcome::AllLoyal);
        assert_eq!(g.players[&who[0]].record.loyal, 1);
        assert_eq!(g.players[&who[1]].record.loyal, 0);
    }

    #[test]
    fn seats_are_refunded_before_the_vote_and_locked_after() {
        let mut g = game(false);
        let who = players(&mut g, 6);
        let id = g.open(&who[0], true, 0).unwrap();
        assert!(g.sit(&who[0], &id, 0).is_err());
        assert!(
            g.quick(&who[1], 0).unwrap() != id,
            "friends tables stay hidden"
        );
        g.tick(FILL_LIMIT_MS);
        assert!(g.tables.is_empty());
        assert!(who.iter().all(|p| g.players[p].balance == 10_000));

        let id = full_table(&mut g, &who[..5], false, 0);
        assert!(g.leave(&who[0], &id).is_err());
        assert!(g.sit(&who[5], &id, 0).is_err());
        assert!(g.vote(&who[5], &id, Vote::Betray, 1).is_err());
        assert_eq!(g.accounted(), g.issued);
    }

    #[test]
    fn friends_tables_do_not_rank() {
        let mut g = game(false);
        let who = players(&mut g, 5);
        let id = full_table(&mut g, &who, true, 0);
        for (i, p) in who.iter().enumerate() {
            let vote = if i == 0 { Vote::Betray } else { Vote::Loyal };
            g.vote(p, &id, vote, 1).unwrap();
        }
        assert_eq!(g.players[&who[0]].balance, 12_000);
        assert_eq!(g.players[&who[0]].record.net, 0);
        assert!(g.contenders().is_empty());
    }

    #[test]
    fn the_final_seats_the_best_13_and_empties_the_chest() {
        let mut g = game(false);
        g.config.final_min_tables = 1;
        let who = players(&mut g, 15);
        for (i, p) in who.iter().enumerate() {
            let r = &mut g.players.get_mut(p).unwrap().record;
            (r.day_net, r.day_tables) = (i as i64, 1);
        }
        // Played nothing today, so a huge total does not help.
        g.players.get_mut(&who[0]).unwrap().record = Record {
            net: 999_999,
            ..Record::default()
        };
        (g.chest, g.issued) = (1_001, g.issued + 1_001);
        let at = g.next_final;
        g.tick(at);
        let id = g.final_table.clone().unwrap();
        assert_eq!(g.next_final, at + g.config.final_every_ms);
        assert_eq!(g.chest, 0);
        assert_eq!(g.accounted(), g.issued);
        let seated = &g.tables[&id].players;
        assert_eq!(seated.len(), 13);
        assert!(!seated.contains(&who[0]) && !seated.contains(&who[1]));

        g.vote(&who[5], &id, Vote::Betray, at + 1).unwrap();
        g.tick(at + g.config.final_vote_ms);
        assert_eq!(g.players[&who[5]].balance, 10_500);
        assert_eq!(g.burned, 501);
        assert_eq!(
            (g.final_table.clone(), g.last_final.clone()),
            (None, Some(id))
        );
        assert_eq!(g.accounted(), g.issued);
    }

    #[test]
    fn a_final_without_enough_players_rolls_over() {
        let mut g = game(false);
        let who = players(&mut g, 5);
        let r = &mut g.players.get_mut(&who[0]).unwrap().record;
        (r.day_net, r.day_tables) = (500, 5);
        (g.chest, g.issued) = (700, g.issued + 700);
        g.tick(g.next_final);
        assert_eq!((g.chest, g.final_table.clone()), (700, None));
        assert_eq!(g.players[&who[0]].record.day_net, 500);
    }

    #[test]
    fn a_restart_across_the_final_still_plays_it() {
        let mut g = game(false);
        let due = g.next_final;
        g.start(g.config.clone(), due + 5);
        assert_eq!(g.next_final, due);
        g.tick(due + 5);
        assert_eq!(g.next_final, due + g.config.final_every_ms);
    }

    #[test]
    fn unused_accounts_make_room() {
        let mut g = game(true);
        let who = players(&mut g, 6);
        // A finished friends table changes no record or balance, but still shows its players.
        let id = full_table(&mut g, &who[..5], true, 0);
        g.settle(&id, 1);
        g.drop_unused_players();
        assert!(!g.players.contains_key(&who[5]));
        assert_eq!((g.players.len(), g.tokens.len()), (16 + 5, 5));
        // A request already on its way from a dropped account is refused, not a crash.
        assert_eq!(g.quick(&who[5], 0), Err(NO_PLAYER));
        assert_eq!(g.refill(&who[5]), Err(NO_PLAYER));
        assert_eq!(g.accounted(), g.issued);
    }

    #[test]
    fn refill_only_when_broke() {
        let mut g = game(false);
        let who = players(&mut g, 1);
        assert!(g.refill(&who[0]).is_err());
        g.players.get_mut(&who[0]).unwrap().balance = 999;
        g.issued -= 9_001;
        g.refill(&who[0]).unwrap();
        assert_eq!(g.players[&who[0]].balance, 10_000);
        assert_eq!(g.accounted(), g.issued);
    }

    #[test]
    fn names_are_clean_and_unique() {
        let mut g = game(false);
        g.join("w1", "Peter").unwrap();
        for name in [
            "PETER",
            "x",
            "  ",
            "a<b>",
            "seventeen letters",
            "\u{3164}\u{3164}",
        ] {
            assert!(g.join("w2", name).is_err(), "{name}");
        }
        g.join("w3", "Phản Bội").unwrap();
    }

    #[test]
    fn a_wallet_is_one_player_with_one_session() {
        let mut g = game(false);
        assert!(g.login("w1", None).is_err(), "a new wallet needs a name");
        let (old, id) = g.login("w1", Some("Peter")).unwrap();
        let (new, same) = g.login("w1", Some("Another name")).unwrap();
        assert_eq!(id, same);
        assert_eq!(g.players[&id].name, "Peter");
        assert_eq!(g.who(&old), Err(NO_PLAYER));
        assert_eq!(g.who(&new), Ok(id.clone()));
        g.logout(&id);
        assert_eq!(g.who(&new), Err(NO_PLAYER));
    }

    #[test]
    fn six_hours_of_bots_lose_nothing_and_survive_a_restart() {
        let mut g = game(true);
        g.config.final_every_ms = 3_600_000;
        g.config.final_offset_ms = 0;
        g.next_final = 3_600_000;
        let mut finals = 0;
        for now in (0..6 * 3_600_000).step_by(1_500) {
            g.tick(now);
            if now % 600_000 == 0 {
                assert_eq!(g.accounted(), g.issued);
                assert!(g.tables.len() < DONE_TABLES_KEPT + 20);
                if g.last_final.is_some() {
                    finals += 1;
                }
            }
        }
        assert!(finals > 10 && g.burned > 0);

        let saved = serde_json::to_string(&g).unwrap();
        let mut back: Game = serde_json::from_str(&saved).unwrap();
        back.start(g.config.clone(), 6 * 3_600_000);
        assert_eq!(back.accounted(), g.issued);
        assert_eq!(back.players.len(), 16);
    }
}
