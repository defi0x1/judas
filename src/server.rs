//! JSON API. The contract lives in docs/API.md.

use std::{
    path::Path,
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRequest, FromRequestParts, Path as UrlPath, Request, State},
    http::{HeaderValue, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use tower_http::services::{ServeDir, ServeFile};

use crate::{
    game::{Fault, Game, Kind, NO_PLAYER, NO_TABLE, Phase, Player, Table},
    rules::Vote,
    wallet::{Challenges, message},
};

/// The lobby is the same for everyone, so it is rebuilt at most twice a second.
const LOBBY_CACHE_MS: u64 = 500;

pub struct App {
    pub game: Mutex<Game>,
    challenges: Mutex<Challenges>,
    lobby: Mutex<(u64, String)>,
}
type Shared = Arc<App>;
type Reply = Result<Json<Value>, Fault>;

impl App {
    pub fn new(game: Game) -> Shared {
        Arc::new(App {
            game: Mutex::new(game),
            challenges: Mutex::default(),
            lobby: Mutex::new((0, String::new())),
        })
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("clock is after 1970")
        .as_millis() as u64
}

pub fn router(app: Shared, web: &Path) -> Router {
    let api = Router::new()
        .route("/challenge", post(challenge))
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route(
            "/me",
            get(|State(a): State<Shared>, u: User| async move { me(&a, &u.0) }),
        )
        .route("/lobby", get(lobby))
        .route("/quick", post(quick))
        .route("/refill", post(refill))
        .route("/tables", post(open_private))
        .route("/tables/{id}", get(table))
        .route("/tables/{id}/sit", post(sit))
        .route("/tables/{id}/leave", post(leave))
        .route("/tables/{id}/vote", post(vote))
        .route("/tables/{id}/chat", post(chat))
        .fallback(|| async { Fault(StatusCode::NOT_FOUND, "No such API call.") })
        .method_not_allowed_fallback(|| async {
            Fault(StatusCode::METHOD_NOT_ALLOWED, "No such API call.")
        })
        .layer(DefaultBodyLimit::max(4 * 1024))
        .with_state(app);
    Router::new()
        .nest("/api", api)
        .fallback_service(ServeDir::new(web).fallback(ServeFile::new(web.join("index.html"))))
}

impl IntoResponse for Fault {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

/// The signed-in player's id.
struct User(String);

impl FromRequestParts<Shared> for User {
    type Rejection = Fault;
    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Result<Self, Fault> {
        let token = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok()?.strip_prefix("Bearer "))
            .unwrap_or_default();
        app.game.lock().unwrap().who(token).map(User)
    }
}

/// The table id in the address.
struct Id(String);

impl FromRequestParts<Shared> for Id {
    type Rejection = Fault;
    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Result<Self, Fault> {
        UrlPath::from_request_parts(parts, app)
            .await
            .map(|UrlPath(id)| Id(id))
            .map_err(|_| NO_TABLE)
    }
}

/// A JSON body, with errors in the same shape as every other error.
struct Body<T>(T);

impl<T: DeserializeOwned> FromRequest<Shared> for Body<T> {
    type Rejection = Fault;
    async fn from_request(req: Request, app: &Shared) -> Result<Self, Fault> {
        Json::from_request(req, app)
            .await
            .map(|Json(body)| Body(body))
            .map_err(|_| Fault(StatusCode::BAD_REQUEST, "The request was not understood."))
    }
}

#[derive(Deserialize)]
struct Ask {
    wallet: String,
}

async fn challenge(State(app): State<Shared>, Body(b): Body<Ask>) -> Reply {
    let nonce = app.challenges.lock().unwrap().issue(&b.wallet, now_ms())?;
    let game = app.game.lock().unwrap();
    Ok(Json(json!({
        "nonce": nonce,
        "message": message(&game.config.site_url, &b.wallet, &nonce),
        "new": game.wallet_player(&b.wallet).is_none(),
    })))
}

#[derive(Deserialize)]
struct Login {
    wallet: String,
    nonce: String,
    signature: Vec<u8>,
    name: Option<String>,
}

async fn login(State(app): State<Shared>, Body(b): Body<Login>) -> Reply {
    let mut challenges = app.challenges.lock().unwrap();
    let mut game = app.game.lock().unwrap();
    challenges.check(
        &game.config.site_url,
        &b.wallet,
        &b.nonce,
        &b.signature,
        now_ms(),
    )?;
    // A name that is refused leaves the nonce valid, so nobody has to sign twice.
    let (token, id) = game.login(&b.wallet, b.name.as_deref())?;
    challenges.used(&b.nonce);
    Ok(Json(json!({ "token": token, "me": me_view(&game, &id)? })))
}

async fn logout(State(app): State<Shared>, User(me): User) -> Json<Value> {
    app.game.lock().unwrap().logout(&me);
    Json(json!({}))
}

fn me(app: &App, id: &str) -> Reply {
    Ok(Json(me_view(&app.game.lock().unwrap(), id)?))
}

async fn refill(State(app): State<Shared>, User(me): User) -> Reply {
    let mut game = app.game.lock().unwrap();
    game.refill(&me)?;
    Ok(Json(me_view(&game, &me)?))
}

async fn quick(State(app): State<Shared>, User(me): User) -> Reply {
    let mut game = app.game.lock().unwrap();
    let id = game.quick(&me, now_ms())?;
    Ok(Json(table_view(&game, &id, Some(&me))))
}

async fn open_private(State(app): State<Shared>, User(me): User) -> Reply {
    let mut game = app.game.lock().unwrap();
    let id = game.open(&me, true, now_ms())?;
    Ok(Json(table_view(&game, &id, Some(&me))))
}

async fn table(State(app): State<Shared>, Id(id): Id, user: Result<User, Fault>) -> Reply {
    let game = app.game.lock().unwrap();
    if !game.tables.contains_key(&id) {
        return Err(NO_TABLE);
    }
    Ok(Json(table_view(
        &game,
        &id,
        user.ok().map(|u| u.0).as_deref(),
    )))
}

async fn sit(State(app): State<Shared>, Id(id): Id, User(me): User) -> Reply {
    let mut game = app.game.lock().unwrap();
    game.sit(&me, &id, now_ms())?;
    Ok(Json(table_view(&game, &id, Some(&me))))
}

async fn leave(State(app): State<Shared>, Id(id): Id, User(me): User) -> Reply {
    let mut game = app.game.lock().unwrap();
    game.leave(&me, &id)?;
    Ok(Json(me_view(&game, &me)?))
}

#[derive(Deserialize)]
struct Cast {
    vote: Vote,
}

async fn vote(State(app): State<Shared>, Id(id): Id, User(me): User, Body(b): Body<Cast>) -> Reply {
    let mut game = app.game.lock().unwrap();
    game.vote(&me, &id, b.vote, now_ms())?;
    Ok(Json(table_view(&game, &id, Some(&me))))
}

#[derive(Deserialize)]
struct Say {
    text: String,
}

async fn chat(State(app): State<Shared>, Id(id): Id, User(me): User, Body(b): Body<Say>) -> Reply {
    let mut game = app.game.lock().unwrap();
    game.chat(&me, &id, &b.text, now_ms())?;
    Ok(Json(table_view(&game, &id, Some(&me))))
}

async fn lobby(State(app): State<Shared>) -> Response {
    let now = now_ms();
    let mut cache = app.lobby.lock().unwrap();
    if now >= cache.0 + LOBBY_CACHE_MS {
        *cache = (now, lobby_view(&app.game.lock().unwrap(), now).to_string());
    }
    let json = HeaderValue::from_static("application/json");
    ([(header::CONTENT_TYPE, json)], cache.1.clone()).into_response()
}

fn who(p: &Player) -> Value {
    json!({ "id": p.id, "name": p.name, "bot": p.bot })
}

fn merged(mut a: Value, b: Value) -> Value {
    if let (Value::Object(a), Value::Object(b)) = (&mut a, b) {
        a.extend(b);
    }
    a
}

fn me_view(game: &Game, id: &str) -> Result<Value, Fault> {
    let p = game.players.get(id).ok_or(NO_PLAYER)?;
    let final_table = game
        .final_table
        .as_ref()
        .filter(|t| game.tables[*t].players.iter().any(|x| x == id));
    Ok(merged(
        who(p),
        json!({
            "wallet": p.wallet,
            "balance": p.balance,
            "table": p.table,
            "final_table": final_table,
            "record": p.record,
        }),
    ))
}

fn card(game: &Game, t: &Table) -> Value {
    json!({
        "id": t.id,
        "kind": t.kind,
        "phase": t.phase(),
        "seats": t.seats,
        "players": t.players.iter().map(|p| who(&game.players[p])).collect::<Vec<_>>(),
        "pot": t.pot,
        "ends_at": t.ends_at,
        "result": t.result,
    })
}

/// Before the reveal this may only say who has voted, never what.
fn table_view(game: &Game, id: &str, viewer: Option<&str>) -> Value {
    let t = &game.tables[id];
    let sealed: Vec<Value> = t
        .players
        .iter()
        .filter_map(|p| Some(json!({ "player": p, "seal": t.ballots.get(p)?.seal })))
        .collect();
    let my_vote = viewer.and_then(|v| t.ballots.get(v)).map(|b| b.vote);
    merged(
        card(game, t),
        json!({
            "now": now_ms(),
            "private": t.private,
            "stake": t.stake,
            "sealed": sealed,
            "my_vote": my_vote,
            "chat": t.chat,
        }),
    )
}

fn lobby_view(game: &Game, now: u64) -> Value {
    let c = &game.config;
    let public = |t: &&Table| t.kind == Kind::Table && !t.private;

    let mut live: Vec<&Table> = game
        .tables
        .values()
        .filter(public)
        .filter(|t| t.phase() != Phase::Done)
        .collect();
    live.sort_by_key(|t| (t.phase() == Phase::Voting, t.opened_at));
    live.truncate(60);

    let mut recent: Vec<&Table> = game
        .tables
        .values()
        .filter(|t| !t.private && t.phase() == Phase::Done)
        .collect();
    recent.sort_by_key(|t| std::cmp::Reverse(t.result.as_ref().map(|r| r.ended_at)));
    recent.truncate(12);

    let contenders: Vec<Value> = game
        .contenders()
        .iter()
        .take(20)
        .map(|(p, qualified)| {
            merged(
                who(p),
                json!({
                    "day_net": p.record.day_net,
                    "day_tables": p.record.day_tables,
                    "qualified": qualified,
                }),
            )
        })
        .collect();

    let top = |score: fn(&Player) -> u64| -> Vec<Value> {
        let mut list: Vec<&Player> = game
            .players
            .values()
            .filter(|p| score(p) > 0 && (c.bots || !p.bot))
            .collect();
        list.sort_by_key(|p| (std::cmp::Reverse((score(p), p.record.net)), &p.id));
        list.iter()
            .take(10)
            .map(|p| merged(who(p), json!(p.record)))
            .collect()
    };

    json!({
        "now": now,
        "config": {
            "seats": c.seats,
            "stake": c.stake,
            "vote_secs": c.vote_ms / 1000,
            "start_balance": c.start_balance,
            "final_seats": c.final_seats,
            "final_vote_secs": c.final_vote_ms / 1000,
            "final_min_tables": c.final_min_tables,
            "mint": c.mint,
            "team_wallet": c.team_wallet,
        },
        "chest": game.chest,
        "burned": game.burned,
        "chest_seed": c.chest_seed,
        "next_final": game.next_final,
        "final_table": game.final_table,
        "last_final": game.last_final,
        "tables": live.iter().map(|t| card(game, t)).collect::<Vec<_>>(),
        "recent": recent.iter().map(|t| card(game, t)).collect::<Vec<_>>(),
        "contenders": contenders,
        "judases": top(|p| p.record.steals),
        "loyalists": top(|p| p.record.loyal),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::game::Config;
    use axum::body::Body as HttpBody;
    use ed25519_dalek::{Signer, SigningKey};
    use http_body_util::BodyExt;
    use tower::ServiceExt;

    async fn call(r: &Router, token: &str, method: &str, url: &str, body: &str) -> (u16, String) {
        let req = Request::builder()
            .method(method)
            .uri(url)
            .header("content-type", "application/json")
            .header("authorization", format!("Bearer {token}"))
            .body(HttpBody::from(body.to_string()))
            .unwrap();
        let res = r.clone().oneshot(req).await.unwrap();
        let status = res.status().as_u16();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (status, String::from_utf8_lossy(&bytes).into())
    }

    #[tokio::test]
    async fn a_full_table_over_http_keeps_votes_secret_until_the_reveal() {
        let config = Config {
            bots: false,
            ..Config::default()
        };
        let app = App::new(Game::new(config, now_ms()));
        let r = router(app.clone(), Path::new("missing"));

        let (mut tokens, mut wallets) = (vec![], vec![]);
        for i in 0..5u8 {
            let key = SigningKey::from_bytes(&[i + 1; 32]);
            let wallet = bs58::encode(key.verifying_key().as_bytes()).into_string();
            let ask = json!({ "wallet": wallet }).to_string();
            let (_, body) = call(&r, "", "POST", "/api/challenge", &ask).await;
            let c: Value = serde_json::from_str(&body).unwrap();
            assert_eq!(c["new"], true);
            let signed = key.sign(c["message"].as_str().unwrap().as_bytes());
            let mut login = json!({
                "wallet": wallet,
                "nonce": c["nonce"],
                "signature": signed.to_bytes().to_vec(),
                "name": "",
            });
            let refused = call(&r, "", "POST", "/api/login", &login.to_string()).await;
            assert_eq!(refused.0, 400);
            login["name"] = json!(format!("P{i}"));
            let (s, body) = call(&r, "", "POST", "/api/login", &login.to_string()).await;
            wallets.push(wallet);
            assert_eq!(s, 200, "{body}");
            let v: Value = serde_json::from_str(&body).unwrap();
            tokens.push(v["token"].as_str().unwrap().to_string());
        }
        assert_eq!(call(&r, "", "POST", "/api/quick", "").await.0, 401);
        let mut id = String::new();
        for t in &tokens {
            let (s, body) = call(&r, t, "POST", "/api/quick", "").await;
            assert_eq!(s, 200, "{body}");
            let v: Value = serde_json::from_str(&body).unwrap();
            id = v["id"].as_str().unwrap().into();
        }
        let url = format!("/api/tables/{id}");
        let vote = format!("{url}/vote");
        assert_eq!(
            call(&r, &tokens[0], "POST", &vote, r#"{"vote":"maybe"}"#)
                .await
                .0,
            400
        );
        let (_, mine) = call(&r, &tokens[0], "POST", &vote, r#"{"vote":"betray"}"#).await;
        assert!(mine.contains(r#""my_vote":"betray""#));

        // Nobody else can see the vote or its nonce, at the table or in the lobby.
        let nonce = {
            let game = app.game.lock().unwrap();
            game.tables[&id]
                .ballots
                .values()
                .next()
                .unwrap()
                .nonce
                .clone()
        };
        for (token, path) in [
            (&tokens[1], url.as_str()),
            (&String::new(), url.as_str()),
            (&tokens[1], "/api/lobby"),
        ] {
            let (_, seen) = call(&r, token, "GET", path, "").await;
            assert!(!seen.contains("betray") && !seen.contains(&nonce), "{seen}");
        }

        for t in &tokens[1..] {
            call(&r, t, "POST", &vote, r#"{"vote":"loyal"}"#).await;
        }
        let (_, seen) = call(&r, "", "GET", &url, "").await;
        assert!(seen.contains("lone_judas") && seen.contains(&nonce));
        assert!(
            wallets.iter().all(|w| !seen.contains(w)),
            "wallets stay private"
        );
        let (_, me) = call(&r, &tokens[0], "GET", "/api/me", "").await;
        assert!(me.contains(r#""balance":12000"#), "{me}");
        assert_eq!(call(&r, "", "GET", "/api/tables/nope", "").await.0, 404);
        for (method, path, status) in [
            ("GET", "/api/nope", 404),
            ("GET", "/api/tables/%FF", 404),
            ("DELETE", "/api/lobby", 405),
        ] {
            let (s, body) = call(&r, "", method, path, "").await;
            assert_eq!(s, status);
            assert!(body.starts_with(r#"{"error":"#), "{path}: {body}");
        }
    }
}
