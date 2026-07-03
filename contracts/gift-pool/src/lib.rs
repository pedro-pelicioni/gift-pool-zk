#![no_std]
//! Gift Pool ZK GiftPool - a privacy-preserving group-gift escrow on Stellar.
//!
//! Guests prove membership in the organizer's guest list with a Groth16/
//! BLS12-381 zero-knowledge proof (see `verifier` + `vk`), so the contract can
//! count each guest at most once (via a nullifier) without learning which guest
//! contributed. Funds are escrowed until `event_date`, accrue a (mock)
//! deterministic yield, and are released to the organizer at `settle`. Any
//! contributor may later, optionally, open a `reveal` commitment to attach their
//! name/message to their gift - selective disclosure controlled by the giver.
//!
//! Curve note: Stellar verifies BLS12-381 pairings natively today (CAP-0059).
//! BN254 and on-chain Poseidon are still proposals, so Poseidon is used only
//! inside the SNARK and the contract compares the Merkle root as a public input.

mod verifier;
mod vk;

#[cfg(test)]
mod test_fixtures;
#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::bls12_381::Fr, token, Address, Bytes, BytesN, Env, Vec,
};
use verifier::{verify_groth16, Proof};

/// A gift landed. Carries no identity - just the running count and the amount
/// (amounts are visible on the token ledger by design in v1).
#[contractevent]
pub struct Contributed {
    pub count: u32,
    pub amount: i128,
}

/// The escrow was released to the organizer.
#[contractevent]
pub struct Settled {
    pub principal: i128,
    pub yield_earned: i128,
}

/// A giver chose to sign their gift. Deliberately carries NO amount: revealing
/// your identity must never expose what you gave. The ledger shows amounts
/// without names; the mural shows names without amounts.
#[contractevent]
pub struct Revealed {
    pub message: Bytes,
}

const SECONDS_PER_YEAR: u64 = 31_536_000;
const DAY_LEDGERS: u32 = 17_280; // ~5s ledgers
const INSTANCE_BUMP_AMOUNT: u32 = 30 * DAY_LEDGERS;
const INSTANCE_LIFETIME_THRESHOLD: u32 = 25 * DAY_LEDGERS;
const ENTRY_BUMP_AMOUNT: u32 = 120 * DAY_LEDGERS;
const ENTRY_LIFETIME_THRESHOLD: u32 = 90 * DAY_LEDGERS;

/// Pool mode. Stored as a `u32` (not an enum) so the config struct parses
/// cleanly from the Stellar CLI / JSON. 0 = Wedding (flagship), 1 = SecretSanta.
pub const MODE_WEDDING: u32 = 0;
pub const MODE_SECRET_SANTA: u32 = 1;

/// Immutable pool configuration, set once at `init`.
#[contracttype]
#[derive(Clone)]
pub struct PoolConfig {
    pub organizer: Address,
    pub token: Address,       // USDC SAC address
    pub guest_root: BytesN<32>, // Poseidon Merkle root of the guest tree (Fr, BE)
    pub pool_id: BytesN<32>,   // domain-separates nullifiers across pools (Fr, BE)
    pub min: i128,             // min contribution (stroops)
    pub max: i128,             // max contribution (stroops)
    pub event_date: u64,       // unix seconds; escrow unlocks at/after this
    pub apr_bps: u32,          // mock yield APR in basis points
    pub mode: u32,             // see MODE_* constants
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidRange = 3,
    EventDatePassed = 4,
    AmountOutOfRange = 5,
    MalformedPublicSignals = 6,
    RootMismatch = 7,
    PoolIdMismatch = 8,
    NullifierAlreadyUsed = 9,
    InvalidProof = 10,
    TooEarlyToSettle = 11,
    AlreadySettled = 12,
    RevealNotFound = 13,
    RevealAlreadyOpened = 14,
}

#[contracttype]
pub enum DataKey {
    Config,
    StartTime,
    TotalPrincipal,
    TotalShares,
    ContribCount,
    Settled,
    Nullifier(BytesN<32>),
    Reveal(BytesN<32>),
}

#[contract]
pub struct GiftPool;

#[contractimpl]
impl GiftPool {
    /// Initialize the pool. Callable once, by the organizer.
    pub fn init(env: Env, cfg: PoolConfig) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(Error::AlreadyInitialized);
        }
        if cfg.min <= 0 || cfg.max < cfg.min {
            return Err(Error::InvalidRange);
        }
        cfg.organizer.require_auth();

        let start = env.ledger().timestamp();
        let s = env.storage().instance();
        s.set(&DataKey::Config, &cfg);
        s.set(&DataKey::StartTime, &start);
        s.set(&DataKey::TotalPrincipal, &0i128);
        s.set(&DataKey::TotalShares, &0i128);
        s.set(&DataKey::ContribCount, &0u32);
        s.set(&DataKey::Settled, &false);
        s.extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
        Ok(())
    }

    /// Contribute anonymously.
    ///
    /// `pub_signals` are the circuit's public signals in order
    /// `[nullifier, root, pool_id]`. The contract binds `root`/`pool_id` to this
    /// pool, rejects a re-used nullifier, verifies the Groth16 proof, then pulls
    /// `amount` USDC from `from` into escrow. `reveal_c` is the giver's reveal
    /// commitment (opened later via `reveal`, or never).
    ///
    /// Returns the new contribution count.
    pub fn contribute(
        env: Env,
        from: Address,
        proof: Proof,
        pub_signals: Vec<Fr>,
        amount: i128,
        reveal_c: BytesN<32>,
    ) -> Result<u32, Error> {
        from.require_auth();
        let cfg = Self::load_config(&env)?;

        let now = env.ledger().timestamp();
        if now >= cfg.event_date {
            return Err(Error::EventDatePassed);
        }
        if amount < cfg.min || amount > cfg.max {
            return Err(Error::AmountOutOfRange);
        }
        if pub_signals.len() != 3 {
            return Err(Error::MalformedPublicSignals);
        }

        // Bind the proof's public inputs to THIS pool (verify the statement, not
        // just the proof). Order: [nullifier, root, pool_id].
        let nullifier = pub_signals.get(0).unwrap().to_bytes();
        let root = pub_signals.get(1).unwrap().to_bytes();
        let pool_id = pub_signals.get(2).unwrap().to_bytes();
        if root != cfg.guest_root {
            return Err(Error::RootMismatch);
        }
        if pool_id != cfg.pool_id {
            return Err(Error::PoolIdMismatch);
        }

        let null_key = DataKey::Nullifier(nullifier);
        if env.storage().persistent().has(&null_key) {
            return Err(Error::NullifierAlreadyUsed);
        }

        // Expensive check last.
        if !verify_groth16(&env, &vk::vk(&env), &proof, &pub_signals) {
            return Err(Error::InvalidProof);
        }

        // Effects: burn the nullifier, register the reveal commitment.
        env.storage().persistent().set(&null_key, &true);
        env.storage()
            .persistent()
            .set(&DataKey::Reveal(reveal_c), &false);

        // Interaction: pull funds into escrow.
        let tok = token::TokenClient::new(&env, &cfg.token);
        tok.transfer(&from, &env.current_contract_address(), &amount);

        // Bookkeeping (shares 1:1 with principal in v1; see README on yield).
        let s = env.storage().instance();
        let principal: i128 = s.get(&DataKey::TotalPrincipal).unwrap_or(0) + amount;
        let shares: i128 = s.get(&DataKey::TotalShares).unwrap_or(0) + amount;
        let count: u32 = s.get(&DataKey::ContribCount).unwrap_or(0) + 1;
        s.set(&DataKey::TotalPrincipal, &principal);
        s.set(&DataKey::TotalShares, &shares);
        s.set(&DataKey::ContribCount, &count);
        s.extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
        env.storage().persistent().extend_ttl(
            &DataKey::Nullifier(pub_signals.get(0).unwrap().to_bytes()),
            ENTRY_LIFETIME_THRESHOLD,
            ENTRY_BUMP_AMOUNT,
        );

        // Event carries no identity - just that a gift landed.
        Contributed { count, amount }.publish(&env);
        Ok(count)
    }

    /// Release principal + accrued yield to the organizer. Permissionless, but
    /// only after `event_date`, and funds always go to the configured organizer.
    pub fn settle(env: Env) -> Result<i128, Error> {
        let cfg = Self::load_config(&env)?;
        let s = env.storage().instance();
        if s.get(&DataKey::Settled).unwrap_or(false) {
            return Err(Error::AlreadySettled);
        }
        let now = env.ledger().timestamp();
        if now < cfg.event_date {
            return Err(Error::TooEarlyToSettle);
        }

        let principal: i128 = s.get(&DataKey::TotalPrincipal).unwrap_or(0);
        let start: u64 = s.get(&DataKey::StartTime).unwrap_or(now);
        let elapsed = now.saturating_sub(start);
        let yield_amt = accrued_yield(principal, elapsed, cfg.apr_bps);
        let payout = principal + yield_amt;

        if payout > 0 {
            let tok = token::TokenClient::new(&env, &cfg.token);
            tok.transfer(&env.current_contract_address(), &cfg.organizer, &payout);
        }

        s.set(&DataKey::Settled, &true);
        s.extend_ttl(INSTANCE_LIFETIME_THRESHOLD, INSTANCE_BUMP_AMOUNT);
        Settled { principal, yield_earned: yield_amt }.publish(&env);
        Ok(payout)
    }

    /// Optionally sign a gift: reveal `(secret, message)` whose sha256 commitment
    /// was registered at `contribute`. Deliberately takes NO amount — signing
    /// your name must never expose what you gave. Knowledge of the preimage is
    /// the only authorization; the giver alone holds it.
    pub fn reveal(env: Env, secret: BytesN<32>, message: Bytes) -> Result<(), Error> {
        let commitment = reveal_commitment(&env, &secret, &message);
        let key = DataKey::Reveal(commitment);
        match env.storage().persistent().get::<_, bool>(&key) {
            None => Err(Error::RevealNotFound),
            Some(true) => Err(Error::RevealAlreadyOpened),
            Some(false) => {
                env.storage().persistent().set(&key, &true);
                env.storage().persistent().extend_ttl(
                    &key,
                    ENTRY_LIFETIME_THRESHOLD,
                    ENTRY_BUMP_AMOUNT,
                );
                Revealed { message }.publish(&env);
                Ok(())
            }
        }
    }

    // ----- views -----

    /// (total_principal, accrued_yield_now, contribution_count)
    pub fn stats(env: Env) -> Result<(i128, i128, u32), Error> {
        let cfg = Self::load_config(&env)?;
        let s = env.storage().instance();
        let principal: i128 = s.get(&DataKey::TotalPrincipal).unwrap_or(0);
        let start: u64 = s.get(&DataKey::StartTime).unwrap_or(0);
        let count: u32 = s.get(&DataKey::ContribCount).unwrap_or(0);
        let now = env.ledger().timestamp();
        let elapsed = now.saturating_sub(start);
        Ok((principal, accrued_yield(principal, elapsed, cfg.apr_bps), count))
    }

    pub fn get_config(env: Env) -> Result<PoolConfig, Error> {
        Self::load_config(&env)
    }

    pub fn is_settled(env: Env) -> bool {
        env.storage()
            .instance()
            .get(&DataKey::Settled)
            .unwrap_or(false)
    }

    /// Whether a given nullifier (32-byte BE field element) has been used.
    pub fn is_nullifier_used(env: Env, nullifier: BytesN<32>) -> bool {
        env.storage()
            .persistent()
            .has(&DataKey::Nullifier(nullifier))
    }

    fn load_config(env: &Env) -> Result<PoolConfig, Error> {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(Error::NotInitialized)
    }
}

/// Simple (non-compounding) interest, matching the mock yield model.
fn accrued_yield(principal: i128, elapsed_secs: u64, apr_bps: u32) -> i128 {
    if principal <= 0 || apr_bps == 0 {
        return 0;
    }
    (principal * apr_bps as i128 * elapsed_secs as i128)
        / (10_000i128 * SECONDS_PER_YEAR as i128)
}

/// reveal_c = sha256( secret(32B BE) || message ). No amount by design: the
/// reveal must never expose what the giver gave. Uses sha256 (a native host
/// function) so the contract can recompute it on-chain today (Poseidon on-chain
/// is CAP-0075, still proposed).
fn reveal_commitment(env: &Env, secret: &BytesN<32>, message: &Bytes) -> BytesN<32> {
    let mut pre = Bytes::from_array(env, &secret.to_array());
    pre.append(message);
    env.crypto().sha256(&pre).to_bytes()
}
