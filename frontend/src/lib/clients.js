// Browser entry for the generated contract clients. Vite compiles the TS
// bindings directly; the Node e2e test uses the transpiled *.node.mjs instead.
export { Client as PoolClient } from "../packages/gift-pool/src/index.ts";
export { Client as UsdcClient } from "../packages/mock-usdc/src/index.ts";
