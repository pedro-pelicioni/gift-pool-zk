// Cross-check: the frontend's resolveInvite (code -> secret + path) reproduces
// exactly what the deploy script builds (leaf/tree/root), and a wrong code cannot
// reach the root. Run: node scripts/test-invite-code.mjs  (from frontend/)
import assert from "assert";
import { buildHasher, buildMerkleTree, leafFromSecret } from "../../circuits/lib/tree.mjs";
import { makeCode, secretFromCode, indexFromCode, FR_ORDER } from "../src/lib/invite-code.mjs";
import { resolveInvite } from "../src/lib/invite.mjs";

function foldToRoot(hasher, leaf, pathElements, pathIndices) {
  let cur = leaf;
  for (let d = 0; d < pathElements.length; d++) {
    const sib = BigInt(pathElements[d]);
    const isLeft = Number(pathIndices[d]) === 0;
    cur = hasher.hash2(isLeft ? cur : sib, isLeft ? sib : cur);
  }
  return cur;
}

const N = 16;
const hasher = await buildHasher();

// Deploy side: codes -> secrets -> leaves -> tree.
const codes = Array.from({ length: N }, (_, i) => makeCode(i));
const secrets = await Promise.all(codes.map(secretFromCode));
const leaves = secrets.map((s) => leafFromSecret(hasher, s));
const tree = buildMerkleTree(hasher, leaves);

// The public config the deploy would write (no secrets, just paths).
const config = {
  invites: codes.map((_, i) => {
    const { pathElements, pathIndices } = tree.proof(i);
    return { index: i, name: `Guest ${i}`, pathElements: pathElements.map(String), pathIndices: pathIndices.map(String) };
  }),
};

for (let i = 0; i < N; i++) {
  assert.equal(await secretFromCode(codes[i]), secrets[i], "secretFromCode is deterministic");
  assert.ok(BigInt(secrets[i]) < FR_ORDER, "secret < scalar field order");
  assert.equal(indexFromCode(codes[i]), i, "index parsed from code");

  const inv = await resolveInvite(config, codes[i]);
  assert.equal(inv.secret, secrets[i], "resolveInvite secret matches deploy");
  assert.equal(inv.index, i, "resolveInvite index");
  const root = foldToRoot(hasher, leafFromSecret(hasher, inv.secret), inv.pathElements, inv.pathIndices);
  assert.equal(root.toString(), tree.root.toString(), "path reconstructs the pool root");
}

// A code with a valid index but the wrong secret must NOT reach the root.
const wrong = await resolveInvite(config, "0.deadbeefdeadbeefdeadbeefdeadbeef");
const wrongRoot = foldToRoot(hasher, leafFromSecret(hasher, wrong.secret), wrong.pathElements, wrong.pathIndices);
assert.notEqual(wrongRoot.toString(), tree.root.toString(), "wrong code cannot reach the root");

console.log(`invite-code test OK: ${N} codes deterministic, secret<r, path reconstructs root, wrong code rejected`);
