//! Sign in with a Solana wallet. The wallet signs a text, never a transaction.

use std::collections::HashMap;

use axum::http::StatusCode;
use ed25519_dalek::{Signature, VerifyingKey};

use crate::game::{Fault, random_hex};

const VALID_MS: u64 = 5 * 60_000;
const MAX_WAITING: usize = 100_000;

/// Texts handed out and not signed yet: nonce to wallet and expiry.
#[derive(Default)]
pub struct Challenges(HashMap<String, (String, u64)>);

impl Challenges {
    pub fn issue(&mut self, wallet: &str, now: u64) -> Result<String, Fault> {
        key(wallet)?;
        if self.0.len() >= MAX_WAITING {
            self.0.retain(|_, (_, until)| *until > now);
        }
        if self.0.len() >= MAX_WAITING {
            return Err(Fault(
                StatusCode::SERVICE_UNAVAILABLE,
                "Too many people are signing in. Try again in a few minutes.",
            ));
        }
        let nonce = random_hex(16);
        self.0
            .insert(nonce.clone(), (wallet.into(), now + VALID_MS));
        Ok(nonce)
    }

    /// Checks that `wallet` signed the text for this nonce. Call `used` once the player is in.
    pub fn check(
        &self,
        site_url: &str,
        wallet: &str,
        nonce: &str,
        signature: &[u8],
        now: u64,
    ) -> Result<(), Fault> {
        if !self
            .0
            .get(nonce)
            .is_some_and(|(to, until)| to == wallet && now < *until)
        {
            return Err(Fault(
                StatusCode::GONE,
                "This sign-in has expired. Connect again.",
            ));
        }
        let signature = Signature::from_slice(signature).map_err(|_| BAD_SIGNATURE)?;
        key(wallet)?
            .verify_strict(message(site_url, wallet, nonce).as_bytes(), &signature)
            .map_err(|_| BAD_SIGNATURE)
    }

    pub fn used(&mut self, nonce: &str) {
        self.0.remove(nonce);
    }
}

const BAD_SIGNATURE: Fault = Fault(
    StatusCode::BAD_REQUEST,
    "The signature does not match this wallet.",
);

fn key(wallet: &str) -> Result<VerifyingKey, Fault> {
    let mut bytes = [0; 32];
    match bs58::decode(wallet).onto(&mut bytes) {
        Ok(32) => VerifyingKey::from_bytes(&bytes).ok(),
        _ => None,
    }
    .ok_or(Fault(
        StatusCode::BAD_REQUEST,
        "This is not a Solana wallet address.",
    ))
}

/// The "Sign In With Solana" text. Wallets that know it warn when the site is not the one named here.
pub fn message(site_url: &str, wallet: &str, nonce: &str) -> String {
    let domain = site_url.split("://").last().unwrap_or(site_url);
    format!(
        "{domain} wants you to sign in with your Solana account:\n{wallet}\n\n\
         Sign in to JUDAS. This only proves the wallet is yours. It moves no money and costs nothing.\n\n\
         URI: {site_url}\nVersion: 1\nChain ID: mainnet\nNonce: {nonce}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    const SITE: &str = "https://judas.example";

    #[test]
    fn only_the_wallet_that_was_asked_can_sign_in() {
        let me = SigningKey::from_bytes(&[7; 32]);
        let thief = SigningKey::from_bytes(&[8; 32]);
        let address = |k: &SigningKey| bs58::encode(k.verifying_key().as_bytes()).into_string();
        let sign = |k: &SigningKey, text: &str| k.sign(text.as_bytes()).to_bytes();
        let (mine, theirs) = (address(&me), address(&thief));
        let mut c = Challenges::default();
        let nonce = c.issue(&mine, 0).unwrap();
        let text = message(SITE, &mine, &nonce);
        let good = sign(&me, &text);

        assert_eq!(c.check(SITE, &mine, &nonce, &good, 1), Ok(()));
        // Wrong key, wrong wallet, another site's text, junk, too late.
        assert!(
            c.check(SITE, &mine, &nonce, &sign(&thief, &text), 1)
                .is_err()
        );
        assert!(
            c.check(SITE, &theirs, &nonce, &sign(&thief, &text), 1)
                .is_err()
        );
        let phished = sign(&me, &message("https://evil.example", &mine, &nonce));
        assert!(c.check(SITE, &mine, &nonce, &phished, 1).is_err());
        assert!(c.check(SITE, &mine, &nonce, b"junk", 1).is_err());
        assert!(c.check(SITE, &mine, &nonce, &good, VALID_MS).is_err());
        c.used(&nonce);
        assert!(c.check(SITE, &mine, &nonce, &good, 1).is_err());
        assert!(c.issue("not a wallet", 0).is_err());
    }
}
