import { expect, test } from "vitest";
import type { Result, Vote } from "./api";
import { amount, checkSeals, clock, isAddress, outcomeSentence, signed } from "./logic";

const people = ["Peter", "Mary", "John", "Martha", "Thomas"].map((name, i) => ({ id: `p${i}`, name, bot: false }));
const result = (outcome: Result["outcome"], votes: [Vote, number][], burned = 0, to_chest = 0): Result => ({
  outcome,
  votes: votes.map(([vote, delta], i) => ({ player: `p${i}`, vote, nonce: "n", delta })),
  burned,
  to_chest,
  ended_at: 0,
});
const say = (kind: "table" | "final", r: Result) => outcomeSentence({ kind, players: people }, r);

test("amounts", () => {
  expect(amount(1234567)).toBe("1,234,567");
  expect(signed(2000)).toBe("+2,000");
  expect(signed(-500)).toBe("\u2212500");
  expect(signed(0)).toBe("0");
});

test("countdown", () => {
  expect(clock(41_001)).toBe("0:42");
  expect(clock(3 * 3_600_000 + 61_000)).toBe("3:01:01");
  expect(clock(-5000)).toBe("0:00");
});

test("table outcomes in one sentence", () => {
  const l: [Vote, number] = ["loyal", -500];
  expect(say("table", result("lone_judas", [["betray", 2000], l, l, l, l]))).toBe("Peter betrayed 4 people and took 2,000.");
  expect(say("table", result("all_loyal", Array(5).fill(["loyal", 0])))).toBe("All 5 stayed loyal. Everyone got their stake back.");
  const b: [Vote, number] = ["betray", -1000];
  expect(say("table", result("judases_caught", [b, b, ["loyal", 333], ["loyal", 333], ["loyal", 333]], 501, 500))).toBe(
    "Peter and Mary got caught betraying the same table and lost 2,000.",
  );
  expect(say("table", result("judases_caught", [b, b, b, b, b], 1250, 3750))).toBe("All 5 betrayed each other and lost 5,000.");
});

test("final outcomes in one sentence", () => {
  const l: [Vote, number] = ["loyal", 0];
  expect(say("final", result("all_loyal", [l, l], 9000))).toBe("Nobody betrayed the final. The whole chest of 9,000 burned.");
  expect(say("final", result("lone_judas", [l, ["betray", 4500]], 4500))).toBe(
    "Mary betrayed the final and took 4,500. The other 4,500 burned.",
  );
  expect(say("final", result("judases_caught", [["betray", 0], ["betray", 0], ["betray", 0], ["betray", 0], ["loyal", 4500]], 4500))).toBe(
    "Peter, Mary and 2 others betrayed the final and got nothing. The one loyal player took 4,500. The other 4,500 burned.",
  );
});

test("seals: match, changed vote, missing seal, no vote", async () => {
  // printf 't1:p0:betray:abc' | shasum -a 256
  const seal = "992fc2f094f8f6ceb72e9e68f9edb21fea97a26060503f8e12ca4ed9da744b34";
  const r: Result = { ...result("lone_judas", []), votes: [
    { player: "p0", vote: "betray", nonce: "abc", delta: 0 },
    { player: "p1", vote: "loyal", nonce: "abc", delta: 0 },
    { player: "p2", vote: "loyal", nonce: "abc", delta: 0 },
    { player: "p3", vote: "loyal", nonce: null, delta: 0 },
  ] };
  const checks = await checkSeals({ id: "t1", sealed: [{ player: "p0", seal }, { player: "p1", seal }] }, r);
  expect(checks.map((c) => c.state)).toEqual(["match", "mismatch", "mismatch", "no_vote"]);
});

test("only real Solana addresses become links", () => {
  expect(isAddress("So11111111111111111111111111111111111111112")).toBe(true);
  expect(isAddress("javascript:alert(1)//aaaaaaaaaaaaaaaaaaaa")).toBe(false);
  expect(isAddress(null)).toBe(false);
});
