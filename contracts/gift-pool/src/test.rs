#![cfg(test)]
//! Behavioural tests for GiftPool. The membership proof, verifying key, and
//! public signals are REAL snarkjs/BLS12-381 artifacts (see test_fixtures.rs and
//! tools/snarkjs-to-soroban.mjs), so `contribute` exercises genuine on-chain
//! Groth16 verification via Stellar's BLS12-381 host functions.

use super::*;
use crate::test_fixtures::{PROOF_A, PROOF_B, PROOF_C, PUB_SIGNALS};
use soroban_sdk::{
    crypto::bls12_381::{Fr, G1Affine, G2Affine},
    testutils::{Address as _, Ledger as _},
    token, Address, Bytes, BytesN, Env, Vec,
};

const MIN: i128 = 100_000_000; // 10 USDC (7 decimals)
const MAX: i128 = 100_000_000_000; // 10,000 USDC
const AMOUNT: i128 = 500_000_000; // 50 USDC
const APR_BPS: u32 = 500; // 5%
const EVENT_DATE: u64 = SECONDS_PER_YEAR; // one year after start (t=0)
const EXPECTED_YIELD: i128 = AMOUNT * APR_BPS as i128 / 10_000; // full-year, flat

struct Harness {
    env: Env,
    client: GiftPoolClient<'static>,
    pool: Address,
    token: token::TokenClient<'static>,
    sac_admin: token::StellarAssetClient<'static>,
    organizer: Address,
    guest: Address,
}

fn proof(env: &Env) -> Proof {
    Proof {
        a: G1Affine::from_bytes(BytesN::from_array(env, &PROOF_A)),
        b: G2Affine::from_bytes(BytesN::from_array(env, &PROOF_B)),
        c: G1Affine::from_bytes(BytesN::from_array(env, &PROOF_C)),
    }
}

// Public signals [nullifier, root, poolId]; optionally override the nullifier
// with a different (valid) field element to simulate a proof/signal mismatch.
fn signals(env: &Env, nullifier_override: Option<[u8; 32]>) -> Vec<Fr> {
    let mut v = Vec::new(env);
    for (i, s) in PUB_SIGNALS.iter().enumerate() {
        let bytes = if i == 0 {
            nullifier_override.unwrap_or(*s)
        } else {
            *s
        };
        v.push_back(Fr::from_bytes(BytesN::from_array(env, &bytes)));
    }
    v
}

fn setup_with(guest_root: [u8; 32], pool_id: [u8; 32], event_date: u64) -> Harness {
    let env = Env::default();
    env.mock_all_auths();

    let sac_admin_addr = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(sac_admin_addr);
    let token = token::TokenClient::new(&env, &sac.address());
    let sac_admin = token::StellarAssetClient::new(&env, &sac.address());

    let organizer = Address::generate(&env);
    let guest = Address::generate(&env);
    sac_admin.mint(&guest, &AMOUNT);

    let pool = env.register(GiftPool, ());
    let client = GiftPoolClient::new(&env, &pool);
    let cfg = PoolConfig {
        organizer: organizer.clone(),
        token: sac.address(),
        guest_root: BytesN::from_array(&env, &guest_root),
        pool_id: BytesN::from_array(&env, &pool_id),
        min: MIN,
        max: MAX,
        event_date,
        apr_bps: APR_BPS,
        mode: MODE_WEDDING,
    };
    client.init(&cfg);

    Harness { env, client, pool, token, sac_admin, organizer, guest }
}

fn setup() -> Harness {
    setup_with(PUB_SIGNALS[1], PUB_SIGNALS[2], EVENT_DATE)
}

fn dummy_reveal_c(env: &Env) -> BytesN<32> {
    BytesN::from_array(env, &[0u8; 32])
}

// ----- happy path -----

#[test]
fn valid_contribution_is_accepted_and_escrowed() {
    let h = setup();
    let count = h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(count, 1);
    assert_eq!(h.token.balance(&h.guest), 0);
    assert_eq!(h.token.balance(&h.pool), AMOUNT);

    let (principal, yield_now, contribs) = h.client.stats();
    assert_eq!(principal, AMOUNT);
    assert_eq!(contribs, 1);
    assert_eq!(yield_now, 0); // no time elapsed yet
}

// ----- proof soundness -----

#[test]
fn invalid_proof_is_rejected() {
    let h = setup();
    // Real proof, but the public signals no longer match it (wrong nullifier).
    let mut wrong = [0u8; 32];
    wrong[31] = 9;
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, Some(wrong)),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::InvalidProof)));
}

#[test]
fn reused_nullifier_is_rejected() {
    let h = setup();
    h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    // Fund the guest again and replay the exact same proof.
    h.sac_admin.mint(&h.guest, &AMOUNT);
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::NullifierAlreadyUsed)));
}

#[test]
fn root_mismatch_is_rejected() {
    let h = setup_with([9u8; 32], PUB_SIGNALS[2], EVENT_DATE);
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::RootMismatch)));
}

#[test]
fn pool_id_mismatch_is_rejected() {
    let h = setup_with(PUB_SIGNALS[1], [7u8; 32], EVENT_DATE);
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::PoolIdMismatch)));
}

// ----- range + timing -----

#[test]
fn amount_below_min_is_rejected() {
    let h = setup();
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &(MIN - 1),
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::AmountOutOfRange)));
}

#[test]
fn amount_above_max_is_rejected() {
    let h = setup();
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &(MAX + 1),
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::AmountOutOfRange)));
}

#[test]
fn contribution_after_event_date_is_rejected() {
    let h = setup();
    h.env.ledger().set_timestamp(EVENT_DATE);
    let res = h.client.try_contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert_eq!(res, Err(Ok(Error::EventDatePassed)));
}

// ----- settlement + yield -----

#[test]
fn settle_before_event_date_is_rejected() {
    let h = setup();
    h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    let res = h.client.try_settle();
    assert_eq!(res, Err(Ok(Error::TooEarlyToSettle)));
}

#[test]
fn settle_pays_principal_plus_yield_to_organizer() {
    let h = setup();
    h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    // Fund the pool's yield reserve (mock strategy stand-in) and advance a year.
    h.sac_admin.mint(&h.pool, &EXPECTED_YIELD);
    h.env.ledger().set_timestamp(EVENT_DATE);

    let payout = h.client.settle();
    assert_eq!(payout, AMOUNT + EXPECTED_YIELD);
    assert_eq!(h.token.balance(&h.organizer), AMOUNT + EXPECTED_YIELD);
    assert_eq!(h.token.balance(&h.pool), 0);
    assert!(h.client.is_settled());

    // Second settle is rejected.
    assert_eq!(h.client.try_settle(), Err(Ok(Error::AlreadySettled)));
}

// ----- selective reveal -----

#[test]
fn reveal_with_correct_secret_opens_once() {
    let h = setup();
    let secret = BytesN::from_array(&h.env, &[42u8; 32]);
    let message = Bytes::from_slice(&h.env, b"With love, Aunt Rose");
    let reveal_c = crate::reveal_commitment(&h.env, &secret, &message);

    h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &reveal_c,
    );

    // Correct opening succeeds.
    h.client.reveal(&secret, &message);
    // Re-opening the same commitment is rejected.
    assert_eq!(
        h.client.try_reveal(&secret, &message),
        Err(Ok(Error::RevealAlreadyOpened))
    );
}

#[test]
fn reveal_with_wrong_secret_is_rejected() {
    let h = setup();
    let secret = BytesN::from_array(&h.env, &[42u8; 32]);
    let message = Bytes::from_slice(&h.env, b"With love, Aunt Rose");
    let reveal_c = crate::reveal_commitment(&h.env, &secret, &message);
    h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &reveal_c,
    );

    let wrong_secret = BytesN::from_array(&h.env, &[43u8; 32]);
    assert_eq!(
        h.client.try_reveal(&wrong_secret, &message),
        Err(Ok(Error::RevealNotFound))
    );
}

// ----- lifecycle guards -----

#[test]
fn double_init_is_rejected() {
    let h = setup();
    let cfg = h.client.get_config();
    assert_eq!(h.client.try_init(&cfg), Err(Ok(Error::AlreadyInitialized)));
}

#[test]
fn nullifier_tracking_is_visible() {
    let h = setup();
    let nullifier = BytesN::from_array(&h.env, &PUB_SIGNALS[0]);
    assert!(!h.client.is_nullifier_used(&nullifier));
    h.client.contribute(
        &h.guest,
        &proof(&h.env),
        &signals(&h.env, None),
        &AMOUNT,
        &dummy_reveal_c(&h.env),
    );
    assert!(h.client.is_nullifier_used(&nullifier));
}
