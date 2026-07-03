import { Buffer } from "buffer";
import {
  Client as ContractClient,
  Spec as ContractSpec
} from "@stellar/stellar-sdk/contract";
export * from "@stellar/stellar-sdk";
import * as contract from "@stellar/stellar-sdk/contract";
import * as rpc from "@stellar/stellar-sdk/rpc";
if (typeof window !== "undefined") {
  window.Buffer = window.Buffer || Buffer;
}
const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CCHTVHHFNT2L4F45RANHM7QAO3HU4C24H3VMEHCF5SXQN5RTO5DZHW4R"
  }
};
class Client extends ContractClient {
  constructor(options) {
    super(
      new ContractSpec([
        "AAAAAAAAAAAAAAAEaW5pdAAAAAQAAAAAAAAABWFkbWluAAAAAAAAEwAAAAAAAAAIZGVjaW1hbHMAAAAEAAAAAAAAAARuYW1lAAAAEAAAAAAAAAAGc3ltYm9sAAAAAAAQAAAAAA==",
        "AAAAAAAAAAtBZG1pbiBtaW50LgAAAAAEbWludAAAAAIAAAAAAAAAAnRvAAAAAAATAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAA",
        "AAAAAAAAAAAAAAAEbmFtZQAAAAAAAAABAAAAEA==",
        "AAAAAgAAAAAAAAAAAAAAB0RhdGFLZXkAAAAABQAAAAAAAAAAAAAABUFkbWluAAAAAAAAAAAAAAAAAAAIRGVjaW1hbHMAAAAAAAAAAAAAAAROYW1lAAAAAAAAAAAAAAAGU3ltYm9sAAAAAAABAAAAAAAAAAdCYWxhbmNlAAAAAAEAAAAT",
        "AAAAAAAAAD9PcGVuIHRlc3RuZXQgZmF1Y2V0IC0gYW55b25lIGNhbiBjcmVkaXQgYW4gYWRkcmVzcyAoTU9DSyBPTkxZKS4AAAAABmZhdWNldAAAAAAAAgAAAAAAAAACdG8AAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAA=",
        "AAAAAAAAAAAAAAAGc3ltYm9sAAAAAAAAAAAAAQAAABA=",
        "AAAAAAAAAAAAAAAHYmFsYW5jZQAAAAABAAAAAAAAAAJpZAAAAAAAEwAAAAEAAAAL",
        "AAAABQAAAAAAAAAAAAAACFRyYW5zZmVyAAAAAQAAAAh0cmFuc2ZlcgAAAAMAAAAAAAAABGZyb20AAAATAAAAAAAAAAAAAAACdG8AAAAAABMAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==",
        "AAAAAAAAAAAAAAAIZGVjaW1hbHMAAAAAAAAAAQAAAAQ=",
        "AAAAAAAAAAAAAAAIdHJhbnNmZXIAAAADAAAAAAAAAARmcm9tAAAAEwAAAAAAAAACdG8AAAAAABMAAAAAAAAABmFtb3VudAAAAAAACwAAAAA="
      ]),
      options
    );
    this.options = options;
  }
  static async deploy(options) {
    return ContractClient.deploy(null, options);
  }
  fromJSON = {
    init: this.txFromJSON,
    mint: this.txFromJSON,
    name: this.txFromJSON,
    faucet: this.txFromJSON,
    symbol: this.txFromJSON,
    balance: this.txFromJSON,
    decimals: this.txFromJSON,
    transfer: this.txFromJSON
  };
}
export {
  Client,
  contract,
  networks,
  rpc
};
