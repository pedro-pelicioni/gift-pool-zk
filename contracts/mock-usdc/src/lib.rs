#![no_std]
//! MockUsdc - a minimal SEP-41-compatible token for the Gift Pool ZK testnet demo.
//!
//! DECLARED MOCK. It stands in for real USDC so the demo's "pay with card"
//! faucet can credit test balances client-side with no issuer, trustline, or
//! KYC friction. It implements exactly the surface the GiftPool needs
//! (`transfer`, `balance`) plus token metadata and an open `faucet`. It is NOT a
//! production token: the faucet mints for free and there are no allowances.
//! The post-hackathon path is a real on/off-ramp (Pix via Etherfuse) to USDC.
use soroban_sdk::{contract, contractevent, contractimpl, contracttype, Address, Env, String};

#[contractevent]
pub struct Transfer {
    pub from: Address,
    pub to: Address,
    pub amount: i128,
}

#[contracttype]
pub enum DataKey {
    Admin,
    Decimals,
    Name,
    Symbol,
    Balance(Address),
}

// Cap a single faucet call at 100,000 USDC (7 decimals) so a fat-fingered demo
// can't mint absurd numbers.
const FAUCET_CAP: i128 = 100_000 * 10_000_000;

#[contract]
pub struct MockUsdc;

#[contractimpl]
impl MockUsdc {
    pub fn init(env: Env, admin: Address, decimals: u32, name: String, symbol: String) {
        let s = env.storage().instance();
        if s.has(&DataKey::Admin) {
            panic!("already initialized");
        }
        s.set(&DataKey::Admin, &admin);
        s.set(&DataKey::Decimals, &decimals);
        s.set(&DataKey::Name, &name);
        s.set(&DataKey::Symbol, &symbol);
    }

    /// Admin mint.
    pub fn mint(env: Env, to: Address, amount: i128) {
        let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap();
        admin.require_auth();
        assert!(amount > 0, "amount must be positive");
        add_balance(&env, &to, amount);
    }

    /// Open testnet faucet - anyone can credit an address (MOCK ONLY).
    pub fn faucet(env: Env, to: Address, amount: i128) {
        assert!(amount > 0 && amount <= FAUCET_CAP, "faucet amount out of range");
        add_balance(&env, &to, amount);
    }

    pub fn transfer(env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        assert!(amount >= 0, "amount must be non-negative");
        let from_balance = balance_of(&env, &from);
        assert!(from_balance >= amount, "insufficient balance");
        env.storage()
            .persistent()
            .set(&DataKey::Balance(from.clone()), &(from_balance - amount));
        add_balance(&env, &to, amount);
        Transfer { from, to, amount }.publish(&env);
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        balance_of(&env, &id)
    }

    pub fn decimals(env: Env) -> u32 {
        env.storage().instance().get(&DataKey::Decimals).unwrap_or(7)
    }

    pub fn name(env: Env) -> String {
        env.storage().instance().get(&DataKey::Name).unwrap()
    }

    pub fn symbol(env: Env) -> String {
        env.storage().instance().get(&DataKey::Symbol).unwrap()
    }
}

fn balance_of(env: &Env, id: &Address) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::Balance(id.clone()))
        .unwrap_or(0)
}

fn add_balance(env: &Env, to: &Address, amount: i128) {
    let b = balance_of(env, to);
    env.storage()
        .persistent()
        .set(&DataKey::Balance(to.clone()), &(b + amount));
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    fn setup() -> (Env, MockUsdcClient<'static>, Address) {
        let env = Env::default();
        env.mock_all_auths();
        let admin = Address::generate(&env);
        let id = env.register(MockUsdc, ());
        let client = MockUsdcClient::new(&env, &id);
        client.init(&admin, &7, &String::from_str(&env, "Test USDC"), &String::from_str(&env, "USDC"));
        (env, client, admin)
    }

    #[test]
    fn faucet_then_transfer() {
        let (env, client, _admin) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        client.faucet(&alice, &1_000_0000000);
        assert_eq!(client.balance(&alice), 1_000_0000000);
        client.transfer(&alice, &bob, &400_0000000);
        assert_eq!(client.balance(&alice), 600_0000000);
        assert_eq!(client.balance(&bob), 400_0000000);
        assert_eq!(client.symbol(), String::from_str(&env, "USDC"));
        assert_eq!(client.decimals(), 7);
    }

    #[test]
    #[should_panic(expected = "insufficient balance")]
    fn transfer_insufficient_panics() {
        let (env, client, _admin) = setup();
        let alice = Address::generate(&env);
        let bob = Address::generate(&env);
        client.faucet(&alice, &100);
        client.transfer(&alice, &bob, &101);
    }
}
