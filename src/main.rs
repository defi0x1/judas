mod game;
mod rules;
mod server;
mod wallet;

use std::{env, error::Error, fs, io::Write, path::Path, sync::Arc, time::Duration};

use game::{Config, Game};
use server::{App, now_ms};
use tokio::signal::unix::{SignalKind, signal};

type Fail = Box<dyn Error + Send + Sync>;

fn text(name: &str) -> Option<String> {
    env::var(name).ok().filter(|v| !v.trim().is_empty())
}

fn number(name: &str, default: u64, min: u64) -> Result<u64, Fail> {
    match text(name) {
        None => Ok(default),
        Some(v) => match v.trim().parse() {
            Ok(n) if n >= min => Ok(n),
            _ => Err(format!("{name} must be a whole number of at least {min}, not {v:?}").into()),
        },
    }
}

fn config() -> Result<Config, Fail> {
    let d = Config::default();
    Ok(Config {
        vote_ms: number("VOTE_SECS", d.vote_ms / 1000, 5)? * 1000,
        final_vote_ms: number("FINAL_VOTE_SECS", d.final_vote_ms / 1000, 5)? * 1000,
        final_every_ms: number("FINAL_EVERY_MIN", d.final_every_ms / 60_000, 1)? * 60_000,
        final_offset_ms: number("FINAL_AT_MIN", d.final_offset_ms / 60_000, 0)? * 60_000,
        chest_seed: number("CHEST_SEED", d.chest_seed, 0)?,
        bots: number("BOTS", 1, 0)? != 0,
        site_url: site_url(d.site_url)?,
        mint: text("JUDAS_MINT"),
        team_wallet: text("TEAM_WALLET"),
        ..d
    })
}

fn site_url(default: String) -> Result<String, Fail> {
    let url = text("SITE_URL").unwrap_or(default);
    let url = url.trim().trim_end_matches('/');
    let host = url
        .strip_prefix("https://")
        .or(url.strip_prefix("http://"))
        .unwrap_or_default();
    if host.is_empty() || host.contains('/') {
        return Err(format!("SITE_URL must look like https://example.com, not {url:?}").into());
    }
    Ok(url.into())
}

fn load(path: &Path, config: Config) -> Result<Game, Fail> {
    if !path.exists() {
        return Ok(Game::new(config, now_ms()));
    }
    let mut game: Game = serde_json::from_str(&fs::read_to_string(path)?).map_err(|e| {
        format!(
            "{} is damaged ({e}). Move it away to start fresh.",
            path.display()
        )
    })?;
    if game.accounted() != game.issued {
        return Err(format!(
            "{} does not add up. Move it away to start fresh.",
            path.display()
        )
        .into());
    }
    game.start(config, now_ms());
    Ok(game)
}

/// Writes to a second file first, so a crash never leaves half a save.
fn save(game: &Game, path: &Path) -> Result<(), Fail> {
    let partial = path.with_extension("tmp");
    let mut file = fs::File::create(&partial)?;
    file.write_all(&serde_json::to_vec(game)?)?;
    // On disk before it replaces the old save, so a power cut leaves one or the other.
    file.sync_all()?;
    fs::rename(&partial, path)?;
    Ok(())
}

#[tokio::main]
async fn main() -> Result<(), Fail> {
    let data = text("DATA_DIR").unwrap_or_else(|| "data".into());
    let web = text("WEB_DIR").unwrap_or_else(|| "web/dist".into());
    let addr = text("ADDR").unwrap_or_else(|| "127.0.0.1:8787".into());
    fs::create_dir_all(&data)?;
    let file = Path::new(&data).join("judas.json");
    let app = App::new(load(&file, config()?)?);
    if !Path::new(&web).join("index.html").exists() {
        eprintln!("No web app in {web}. Build it with: cd web && npm ci && npm run build");
    }

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    println!("JUDAS is open at http://{}", listener.local_addr()?);

    let clock = (Arc::clone(&app), file.clone());
    tokio::spawn(async move {
        let (app, file) = clock;
        let mut every = tokio::time::interval(Duration::from_millis(250));
        let mut beat = 0u64;
        loop {
            every.tick().await;
            beat += 1;
            let mut game = app.game.lock().unwrap();
            game.tick(now_ms());
            // At most one second of play is lost in a crash.
            if beat.is_multiple_of(4)
                && let Err(e) = save(&game, &file)
            {
                eprintln!("Could not save the game: {e}");
            }
        }
    });

    let mut stop = signal(SignalKind::terminate())?;
    tokio::select! {
        done = axum::serve(listener, server::router(Arc::clone(&app), Path::new(&web))) => done?,
        _ = tokio::signal::ctrl_c() => {}
        _ = stop.recv() => {}
    }
    // Keeps the lock until the process ends, so no vote is accepted after the last save.
    let game = app.game.lock().unwrap();
    save(&game, &file)?;
    std::process::exit(0)
}
