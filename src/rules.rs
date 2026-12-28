//! What each vote pays. Pure functions: no clock, no randomness, no state.

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Vote {
    Loyal,
    Betray,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    AllLoyal,
    LoneJudas,
    JudasesCaught,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Payout {
    pub outcome: Outcome,
    /// What each seat receives from the pot, in seat order.
    pub paid: Vec<u64>,
    pub burned: u64,
    pub to_chest: u64,
}

fn outcome(votes: &[Vote]) -> Outcome {
    match votes.iter().filter(|v| **v == Vote::Betray).count() {
        0 => Outcome::AllLoyal,
        1 => Outcome::LoneJudas,
        _ => Outcome::JudasesCaught,
    }
}

/// A regular table: every seat put in `stake`.
/// Rounding dust is burned, so nothing is created or lost.
pub fn settle_table(votes: &[Vote], stake: u64) -> Payout {
    let pot = stake * votes.len() as u64;
    let outcome = outcome(votes);
    let loyal = votes.iter().filter(|v| **v == Vote::Loyal).count() as u64;
    let judases = votes.len() as u64 - loyal;
    let (for_loyal, for_judas, to_chest) = match outcome {
        Outcome::AllLoyal => (stake, 0, 0),
        Outcome::LoneJudas => (stake - stake / 2, stake + stake / 2 * loyal, 0),
        Outcome::JudasesCaught => {
            let lost = judases * stake;
            match (lost / 2).checked_div(loyal) {
                Some(share) => (stake + share, 0, lost / 4),
                // Everyone betrayed: the loyal half goes to the chest.
                None => (0, 0, lost / 4 + lost / 2),
            }
        }
    };
    pay(votes, outcome, pot, for_loyal, for_judas, to_chest)
}

/// The final: 13 seats play for the chest and stake nothing. At least half is always burned.
pub fn settle_final(votes: &[Vote], chest: u64) -> Payout {
    let outcome = outcome(votes);
    let loyal = votes.iter().filter(|v| **v == Vote::Loyal).count() as u64;
    let (for_loyal, for_judas) = match outcome {
        Outcome::AllLoyal => (0, 0),
        Outcome::LoneJudas => (0, chest / 2),
        Outcome::JudasesCaught => ((chest / 2).checked_div(loyal).unwrap_or(0), 0),
    };
    pay(votes, outcome, chest, for_loyal, for_judas, 0)
}

fn pay(
    votes: &[Vote],
    outcome: Outcome,
    pot: u64,
    for_loyal: u64,
    for_judas: u64,
    to_chest: u64,
) -> Payout {
    let paid: Vec<u64> = votes
        .iter()
        .map(|v| match v {
            Vote::Loyal => for_loyal,
            Vote::Betray => for_judas,
        })
        .collect();
    let burned = pot - to_chest - paid.iter().sum::<u64>();
    Payout {
        outcome,
        paid,
        burned,
        to_chest,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Vote::{Betray as B, Loyal as L};

    #[test]
    fn table_pays_what_the_rules_say() {
        let p = settle_table(&[L; 5], 1000);
        assert_eq!((p.paid, p.burned, p.to_chest), (vec![1000; 5], 0, 0));

        let p = settle_table(&[L, B, L, L, L], 1000);
        assert_eq!(p.outcome, Outcome::LoneJudas);
        assert_eq!(p.paid, vec![500, 3000, 500, 500, 500]);
        assert_eq!((p.burned, p.to_chest), (0, 0));

        // Two caught: 2,000 lost. 1,000 to three loyal players, 500 burned plus 1 of dust, 500 to the chest.
        let p = settle_table(&[B, B, L, L, L], 1000);
        assert_eq!(p.paid, vec![0, 0, 1333, 1333, 1333]);
        assert_eq!((p.burned, p.to_chest), (501, 500));

        let p = settle_table(&[B; 5], 1000);
        assert_eq!((p.paid, p.burned, p.to_chest), (vec![0; 5], 1250, 3750));
    }

    #[test]
    fn final_always_burns_at_least_half() {
        for judases in 0..=13 {
            for chest in [0, 1, 7, 1000, 99_999] {
                let mut v = vec![L; 13];
                v[..judases].fill(B);
                let p = settle_final(&v, chest);
                assert_eq!(p.paid.iter().sum::<u64>() + p.burned, chest);
                assert!(p.burned * 2 >= chest);
            }
        }
    }

    #[test]
    fn every_vote_pattern_and_stake_conserves_the_pot() {
        for stake in [1, 2, 3, 7, 999, 1000] {
            for bits in 0..32u32 {
                let v: Vec<Vote> = (0..5)
                    .map(|i| if bits >> i & 1 == 1 { B } else { L })
                    .collect();
                let p = settle_table(&v, stake);
                assert_eq!(
                    p.paid.iter().sum::<u64>() + p.burned + p.to_chest,
                    stake * 5
                );
            }
        }
    }
}
