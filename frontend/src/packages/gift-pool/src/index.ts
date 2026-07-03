import { Buffer } from "buffer";
import { Address } from "@stellar/stellar-sdk";
import {
  AssembledTransaction,
  Client as ContractClient,
  ClientOptions as ContractClientOptions,
  MethodOptions,
  Result,
  Spec as ContractSpec,
} from "@stellar/stellar-sdk/contract";
import type {
  u32,
  i32,
  u64,
  i64,
  u128,
  i128,
  u256,
  i256,
  Option,
  Timepoint,
  Duration,
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
export * as contract from "@stellar/stellar-sdk/contract";
export * as rpc from "@stellar/stellar-sdk/rpc";

if (typeof window !== "undefined") {
  //@ts-ignore Buffer exists
  window.Buffer = window.Buffer || Buffer;
}


export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CCRV7PO2MVZPMRHXBXVPCWZO436MU5D666FBJF5Y6OKHJZIVQDNYYS72",
  }
} as const

export const Errors = {
  1: {message:"AlreadyInitialized"},
  2: {message:"NotInitialized"},
  3: {message:"InvalidRange"},
  4: {message:"EventDatePassed"},
  5: {message:"AmountOutOfRange"},
  6: {message:"MalformedPublicSignals"},
  7: {message:"RootMismatch"},
  8: {message:"PoolIdMismatch"},
  9: {message:"NullifierAlreadyUsed"},
  10: {message:"InvalidProof"},
  11: {message:"TooEarlyToSettle"},
  12: {message:"AlreadySettled"},
  13: {message:"RevealNotFound"},
  14: {message:"RevealAlreadyOpened"}
}

export type DataKey = {tag: "Config", values: void} | {tag: "StartTime", values: void} | {tag: "TotalPrincipal", values: void} | {tag: "TotalShares", values: void} | {tag: "ContribCount", values: void} | {tag: "Settled", values: void} | {tag: "Nullifier", values: readonly [Buffer]} | {tag: "Reveal", values: readonly [Buffer]};




/**
 * Immutable pool configuration, set once at `init`.
 */
export interface PoolConfig {
  apr_bps: u32;
  event_date: u64;
  guest_root: Buffer;
  max: i128;
  min: i128;
  mode: u32;
  organizer: string;
  pool_id: Buffer;
  token: string;
}



export interface Proof {
  a: Buffer;
  b: Buffer;
  c: Buffer;
}


export interface VerificationKey {
  alpha: Buffer;
  beta: Buffer;
  delta: Buffer;
  gamma: Buffer;
  ic: Array<Buffer>;
}

export interface Client {
  /**
   * Construct and simulate a init transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Initialize the pool. Callable once, by the organizer.
   */
  init: ({cfg}: {cfg: PoolConfig}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a stats transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * (total_principal, accrued_yield_now, contribution_count)
   */
  stats: (options?: MethodOptions) => Promise<AssembledTransaction<Result<readonly [i128, i128, u32]>>>

  /**
   * Construct and simulate a reveal transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Optionally sign a gift: reveal `(secret, message)` whose sha256 commitment
   * was registered at `contribute`. Deliberately takes NO amount — signing
   * your name must never expose what you gave. Knowledge of the preimage is
   * the only authorization; the giver alone holds it.
   */
  reveal: ({secret, message}: {secret: Buffer, message: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Result<void>>>

  /**
   * Construct and simulate a settle transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Release principal + accrued yield to the organizer. Permissionless, but
   * only after `event_date`, and funds always go to the configured organizer.
   */
  settle: (options?: MethodOptions) => Promise<AssembledTransaction<Result<i128>>>

  /**
   * Construct and simulate a contribute transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Contribute anonymously.
   * 
   * `pub_signals` are the circuit's public signals in order
   * `[nullifier, root, pool_id]`. The contract binds `root`/`pool_id` to this
   * pool, rejects a re-used nullifier, verifies the Groth16 proof, then pulls
   * `amount` USDC from `from` into escrow. `reveal_c` is the giver's reveal
   * commitment (opened later via `reveal`, or never).
   * 
   * Returns the new contribution count.
   */
  contribute: ({from, proof, pub_signals, amount, reveal_c}: {from: string, proof: Proof, pub_signals: Array<u256>, amount: i128, reveal_c: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<Result<u32>>>

  /**
   * Construct and simulate a get_config transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  get_config: (options?: MethodOptions) => Promise<AssembledTransaction<Result<PoolConfig>>>

  /**
   * Construct and simulate a is_settled transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   */
  is_settled: (options?: MethodOptions) => Promise<AssembledTransaction<boolean>>

  /**
   * Construct and simulate a is_nullifier_used transaction. Returns an `AssembledTransaction` object which will have a `result` field containing the result of the simulation. If this transaction changes contract state, you will need to call `signAndSend()` on the returned object.
   * Whether a given nullifier (32-byte BE field element) has been used.
   */
  is_nullifier_used: ({nullifier}: {nullifier: Buffer}, options?: MethodOptions) => Promise<AssembledTransaction<boolean>>

}
export class Client extends ContractClient {
  static async deploy<T = Client>(
    /** Options for initializing a Client as well as for calling a method, with extras specific to deploying. */
    options: MethodOptions &
      Omit<ContractClientOptions, "contractId"> & {
        /** The hash of the Wasm blob, which must already be installed on-chain. */
        wasmHash: Buffer | string;
        /** Salt used to generate the contract's ID. Passed through to {@link Operation.createCustomContract}. Default: random. */
        salt?: Buffer | Uint8Array;
        /** The format used to decode `wasmHash`, if it's provided as a string. */
        format?: "hex" | "base64";
      }
  ): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(null, options)
  }
  constructor(public readonly options: ContractClientOptions) {
    super(
      new ContractSpec([ "AAAABAAAAAAAAAAAAAAABUVycm9yAAAAAAAADgAAAAAAAAASQWxyZWFkeUluaXRpYWxpemVkAAAAAAABAAAAAAAAAA5Ob3RJbml0aWFsaXplZAAAAAAAAgAAAAAAAAAMSW52YWxpZFJhbmdlAAAAAwAAAAAAAAAPRXZlbnREYXRlUGFzc2VkAAAAAAQAAAAAAAAAEEFtb3VudE91dE9mUmFuZ2UAAAAFAAAAAAAAABZNYWxmb3JtZWRQdWJsaWNTaWduYWxzAAAAAAAGAAAAAAAAAAxSb290TWlzbWF0Y2gAAAAHAAAAAAAAAA5Qb29sSWRNaXNtYXRjaAAAAAAACAAAAAAAAAAUTnVsbGlmaWVyQWxyZWFkeVVzZWQAAAAJAAAAAAAAAAxJbnZhbGlkUHJvb2YAAAAKAAAAAAAAABBUb29FYXJseVRvU2V0dGxlAAAACwAAAAAAAAAOQWxyZWFkeVNldHRsZWQAAAAAAAwAAAAAAAAADlJldmVhbE5vdEZvdW5kAAAAAAANAAAAAAAAABNSZXZlYWxBbHJlYWR5T3BlbmVkAAAAAA4=",
        "AAAAAAAAADVJbml0aWFsaXplIHRoZSBwb29sLiBDYWxsYWJsZSBvbmNlLCBieSB0aGUgb3JnYW5pemVyLgAAAAAAAARpbml0AAAAAQAAAAAAAAADY2ZnAAAAB9AAAAAKUG9vbENvbmZpZwAAAAAAAQAAA+kAAAACAAAAAw==",
        "AAAAAAAAADgodG90YWxfcHJpbmNpcGFsLCBhY2NydWVkX3lpZWxkX25vdywgY29udHJpYnV0aW9uX2NvdW50KQAAAAVzdGF0cwAAAAAAAAAAAAABAAAD6QAAA+0AAAADAAAACwAAAAsAAAAEAAAAAw==",
        "AAAAAgAAAAAAAAAAAAAAB0RhdGFLZXkAAAAACAAAAAAAAAAAAAAABkNvbmZpZwAAAAAAAAAAAAAAAAAJU3RhcnRUaW1lAAAAAAAAAAAAAAAAAAAOVG90YWxQcmluY2lwYWwAAAAAAAAAAAAAAAAAC1RvdGFsU2hhcmVzAAAAAAAAAAAAAAAADENvbnRyaWJDb3VudAAAAAAAAAAAAAAAB1NldHRsZWQAAAAAAQAAAAAAAAAJTnVsbGlmaWVyAAAAAAAAAQAAA+4AAAAgAAAAAQAAAAAAAAAGUmV2ZWFsAAAAAAABAAAD7gAAACA=",
        "AAAAAAAAAQ1PcHRpb25hbGx5IHNpZ24gYSBnaWZ0OiByZXZlYWwgYChzZWNyZXQsIG1lc3NhZ2UpYCB3aG9zZSBzaGEyNTYgY29tbWl0bWVudAp3YXMgcmVnaXN0ZXJlZCBhdCBgY29udHJpYnV0ZWAuIERlbGliZXJhdGVseSB0YWtlcyBOTyBhbW91bnQg4oCUIHNpZ25pbmcKeW91ciBuYW1lIG11c3QgbmV2ZXIgZXhwb3NlIHdoYXQgeW91IGdhdmUuIEtub3dsZWRnZSBvZiB0aGUgcHJlaW1hZ2UgaXMKdGhlIG9ubHkgYXV0aG9yaXphdGlvbjsgdGhlIGdpdmVyIGFsb25lIGhvbGRzIGl0LgAAAAAAAAZyZXZlYWwAAAAAAAIAAAAAAAAABnNlY3JldAAAAAAD7gAAACAAAAAAAAAAB21lc3NhZ2UAAAAADgAAAAEAAAPpAAAAAgAAAAM=",
        "AAAAAAAAAJFSZWxlYXNlIHByaW5jaXBhbCArIGFjY3J1ZWQgeWllbGQgdG8gdGhlIG9yZ2FuaXplci4gUGVybWlzc2lvbmxlc3MsIGJ1dApvbmx5IGFmdGVyIGBldmVudF9kYXRlYCwgYW5kIGZ1bmRzIGFsd2F5cyBnbyB0byB0aGUgY29uZmlndXJlZCBvcmdhbml6ZXIuAAAAAAAABnNldHRsZQAAAAAAAAAAAAEAAAPpAAAACwAAAAM=",
        "AAAABQAAAClUaGUgZXNjcm93IHdhcyByZWxlYXNlZCB0byB0aGUgb3JnYW5pemVyLgAAAAAAAAAAAAAHU2V0dGxlZAAAAAABAAAAB3NldHRsZWQAAAAAAgAAAAAAAAAJcHJpbmNpcGFsAAAAAAAACwAAAAAAAAAAAAAADHlpZWxkX2Vhcm5lZAAAAAsAAAAAAAAAAg==",
        "AAAABQAAAMlBIGdpdmVyIGNob3NlIHRvIHNpZ24gdGhlaXIgZ2lmdC4gRGVsaWJlcmF0ZWx5IGNhcnJpZXMgTk8gYW1vdW50OiByZXZlYWxpbmcKeW91ciBpZGVudGl0eSBtdXN0IG5ldmVyIGV4cG9zZSB3aGF0IHlvdSBnYXZlLiBUaGUgbGVkZ2VyIHNob3dzIGFtb3VudHMKd2l0aG91dCBuYW1lczsgdGhlIG11cmFsIHNob3dzIG5hbWVzIHdpdGhvdXQgYW1vdW50cy4AAAAAAAAAAAAACFJldmVhbGVkAAAAAQAAAAhyZXZlYWxlZAAAAAEAAAAAAAAAB21lc3NhZ2UAAAAADgAAAAAAAAAC",
        "AAAAAQAAADFJbW11dGFibGUgcG9vbCBjb25maWd1cmF0aW9uLCBzZXQgb25jZSBhdCBgaW5pdGAuAAAAAAAAAAAAAApQb29sQ29uZmlnAAAAAAAJAAAAAAAAAAdhcHJfYnBzAAAAAAQAAAAAAAAACmV2ZW50X2RhdGUAAAAAAAYAAAAAAAAACmd1ZXN0X3Jvb3QAAAAAA+4AAAAgAAAAAAAAAANtYXgAAAAACwAAAAAAAAADbWluAAAAAAsAAAAAAAAABG1vZGUAAAAEAAAAAAAAAAlvcmdhbml6ZXIAAAAAAAATAAAAAAAAAAdwb29sX2lkAAAAA+4AAAAgAAAAAAAAAAV0b2tlbgAAAAAAABM=",
        "AAAAAAAAAYNDb250cmlidXRlIGFub255bW91c2x5LgoKYHB1Yl9zaWduYWxzYCBhcmUgdGhlIGNpcmN1aXQncyBwdWJsaWMgc2lnbmFscyBpbiBvcmRlcgpgW251bGxpZmllciwgcm9vdCwgcG9vbF9pZF1gLiBUaGUgY29udHJhY3QgYmluZHMgYHJvb3RgL2Bwb29sX2lkYCB0byB0aGlzCnBvb2wsIHJlamVjdHMgYSByZS11c2VkIG51bGxpZmllciwgdmVyaWZpZXMgdGhlIEdyb3RoMTYgcHJvb2YsIHRoZW4gcHVsbHMKYGFtb3VudGAgVVNEQyBmcm9tIGBmcm9tYCBpbnRvIGVzY3Jvdy4gYHJldmVhbF9jYCBpcyB0aGUgZ2l2ZXIncyByZXZlYWwKY29tbWl0bWVudCAob3BlbmVkIGxhdGVyIHZpYSBgcmV2ZWFsYCwgb3IgbmV2ZXIpLgoKUmV0dXJucyB0aGUgbmV3IGNvbnRyaWJ1dGlvbiBjb3VudC4AAAAACmNvbnRyaWJ1dGUAAAAAAAUAAAAAAAAABGZyb20AAAATAAAAAAAAAAVwcm9vZgAAAAAAB9AAAAAFUHJvb2YAAAAAAAAAAAAAC3B1Yl9zaWduYWxzAAAAA+oAAAAMAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAACHJldmVhbF9jAAAD7gAAACAAAAABAAAD6QAAAAQAAAAD",
        "AAAAAAAAAAAAAAAKZ2V0X2NvbmZpZwAAAAAAAAAAAAEAAAPpAAAH0AAAAApQb29sQ29uZmlnAAAAAAAD",
        "AAAAAAAAAAAAAAAKaXNfc2V0dGxlZAAAAAAAAAAAAAEAAAAB",
        "AAAABQAAAIVBIGdpZnQgbGFuZGVkLiBDYXJyaWVzIG5vIGlkZW50aXR5IC0ganVzdCB0aGUgcnVubmluZyBjb3VudCBhbmQgdGhlIGFtb3VudAooYW1vdW50cyBhcmUgdmlzaWJsZSBvbiB0aGUgdG9rZW4gbGVkZ2VyIGJ5IGRlc2lnbiBpbiB2MSkuAAAAAAAAAAAAAAtDb250cmlidXRlZAAAAAABAAAAC2NvbnRyaWJ1dGVkAAAAAAIAAAAAAAAABWNvdW50AAAAAAAABAAAAAAAAAAAAAAABmFtb3VudAAAAAAACwAAAAAAAAAC",
        "AAAAAAAAAENXaGV0aGVyIGEgZ2l2ZW4gbnVsbGlmaWVyICgzMi1ieXRlIEJFIGZpZWxkIGVsZW1lbnQpIGhhcyBiZWVuIHVzZWQuAAAAABFpc19udWxsaWZpZXJfdXNlZAAAAAAAAAEAAAAAAAAACW51bGxpZmllcgAAAAAAA+4AAAAgAAAAAQAAAAE=",
        "AAAAAQAAAAAAAAAAAAAABVByb29mAAAAAAAAAwAAAAAAAAABYQAAAAAAA+4AAABgAAAAAAAAAAFiAAAAAAAD7gAAAMAAAAAAAAAAAWMAAAAAAAPuAAAAYA==",
        "AAAAAQAAAAAAAAAAAAAAD1ZlcmlmaWNhdGlvbktleQAAAAAFAAAAAAAAAAVhbHBoYQAAAAAAA+4AAABgAAAAAAAAAARiZXRhAAAD7gAAAMAAAAAAAAAABWRlbHRhAAAAAAAD7gAAAMAAAAAAAAAABWdhbW1hAAAAAAAD7gAAAMAAAAAAAAAAAmljAAAAAAPqAAAD7gAAAGA=" ]),
      options
    )
  }
  public readonly fromJSON = {
    init: this.txFromJSON<Result<void>>,
        stats: this.txFromJSON<Result<readonly [i128, i128, u32]>>,
        reveal: this.txFromJSON<Result<void>>,
        settle: this.txFromJSON<Result<i128>>,
        contribute: this.txFromJSON<Result<u32>>,
        get_config: this.txFromJSON<Result<PoolConfig>>,
        is_settled: this.txFromJSON<boolean>,
        is_nullifier_used: this.txFromJSON<boolean>
  }
}