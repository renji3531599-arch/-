// tests/balance.test.ts — economy & pacing invariants
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/game/balance';

const finite = (n: number, label: string) => {
  assert.ok(Number.isFinite(n), `${label} must be finite, got ${n}`);
  return n;
};

test('upgrade cost curve is positive, integer and strictly increasing', () => {
  for (let i = 0; i < B.UPGRADES.length; i++) {
    const u = B.UPGRADES[i];
    let prev = -1;
    for (let lv = 0; lv < u.max; lv++) {
      const c = B.upgradeCost(i, lv);
      assert.ok(Number.isInteger(c) && c > 0, `${u.name} lv${lv} cost ${c}`);
      assert.ok(c > prev, `${u.name} cost must grow: lv${lv}`);
      prev = c;
    }
    // final level must not be trivially cheap nor infinite
    assert.ok(B.upgradeCost(i, u.max - 1) < 1e9, `${u.name} endgame cost sane`);
  }
});

test('power & luck scale within designed bands', () => {
  assert.equal(B.startPower(0), 10);
  assert.ok(B.startPower(10) > B.startPower(0));
  for (let lv = 0; lv <= 12; lv++) {
    const t = B.luckTier(lv);
    assert.ok(t.x4 > 0 && t.x4 < t.x3 && t.x3 < 1, `luck tier lv${lv}`);
    assert.ok(t.badFloor > 0.4 && t.badFloor <= 0.78, `badFloor lv${lv}`);
    const d = B.dmgTaken(lv);
    assert.ok(d >= 0.06 && d <= 0.18, `dmgTaken lv${lv}`);
  }
});

test('rowCount stays capped and non-decreasing', () => {
  let prev = 0;
  for (let s = 1; s <= 80; s++) {
    const n = B.rowCount(s, 0);
    assert.ok(Number.isInteger(n) && n >= 12 && n <= 34, `rowCount stage${s}=${n}`);
    assert.ok(n >= prev, `rowCount must not shrink at stage ${s}`);
    prev = n;
  }
});

test('wallHP grows geometrically with a boss bump', () => {
  assert.equal(B.wallHP(1), 5400);
  const r2 = B.wallHP(2) / B.wallHP(1);
  assert.ok(r2 > 1.9 && r2 < 2.2, `stage2 growth ${r2}`);
  assert.ok(B.isBossStage(5) && !B.isBossStage(6));
  // boss step (4→5) includes the ×1.42 boss factor: growth across it exceeds normal growth
  const bossStep = B.wallHP(5) / B.wallHP(4);
  const normalStep = B.wallHP(7) / B.wallHP(6);
  assert.ok(bossStep > normalStep * 1.3, `boss bump ${bossStep} vs ${normalStep}`);
});

test('rewards are positive integers across the whole stage range', () => {
  for (let s = 1; s <= 60; s++) {
    const sr = B.shardReward(1000, 500, s, 1);
    assert.ok(Number.isInteger(sr) && sr > 0, `shardReward stage${s}`);
    const fr = B.failReward(50, s, 1);
    assert.ok(Number.isInteger(fr) && fr > 0, `failReward stage${s}`);
  }
  assert.ok(B.shardReward(5000, 100, 10, 2) > B.shardReward(5000, 100, 10, 1), 'mult scales reward');
});

test('prestige math: gated at PRESTIGE_AT, monotonic, meaningful', () => {
  assert.equal(B.prismGain(B.PRESTIGE_AT - 1), 0);
  assert.ok(B.prismGain(B.PRESTIGE_AT) >= 1, 'first prestige must grant at least 1 prism');
  let prev = -1;
  for (let best = 1; best <= 300; best++) {
    const g = B.prismGain(best);
    assert.ok(Number.isInteger(g) && g >= 0, `prismGain(${best})`);
    assert.ok(g >= prev, `prismGain monotonic at ${best}`);
    prev = g;
  }
  assert.ok(B.prismPowerMult(B.prismGain(100)) > 2, 'deep prestige meaningfully boosts power');
});

test('achievements:14 entries, bitmask counting, multiplier bound', () => {
  assert.equal(B.ACHIEVEMENTS.length, 14);
  assert.equal(B.achvCount(0), 0);
  const full = (1 << B.ACHIEVEMENTS.length) - 1;
  assert.equal(B.achvCount(full), 14);
  assert.equal(B.achvMult(0), 1);
  assert.ok(B.achvMult(full) <= 1 + B.ACHV_BONUS * 14 + 1e-9);
  // tests accept a default save without throwing
  const def = {
    v: 1, shards: 0, prisms: 0, stage: 1, best: 1,
    upgrades: new Array(8).fill(0), achv: 0,
    stats: { runs: 0, clears: 0, fails: 0, bestChain: 0, maxPower: 0, totalShards: 0, gates: 0, prestiges: 0 },
    settings: { bgm: 0.8, se: 0.9, hapt: true, quality: 1 },
    tut: 0, last: 0, pending: 0, birth: 0,
  } as import('../src/core/save').SaveData;
  for (const a of B.ACHIEVEMENTS) assert.equal(a.test(def), false, `${a.name} false on fresh save`);
});

test('offline rate: integer, positive, scales with depth', () => {
  const r1 = B.offlineRate(1, 0);
  assert.ok(Number.isInteger(r1) && r1 >= 1);
  assert.ok(B.offlineRate(20, 0) > r1);
  assert.ok(B.offlineRate(20, 10) > B.offlineRate(20, 0));
});

// ---------------------------------------------------------------------------
// stage-1 pacing simulation: skilled play must clear, careless play must not
// ---------------------------------------------------------------------------
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function simulateStage1(mode: 'ideal' | 'random', seed: number): number {
  const rng = lcg(seed);
  const luck = B.luckTier(0);
  const capB = B.chainCap(0);
  const per = B.chainPer(0);
  const gates = B.rowCount(1, 0); // 13
  let power = B.startPower(0);
  let chain = 0;
  for (let g = 0; g < gates; g++) {
    const pickGood = mode === 'ideal' ? true : rng() < 0.5;
    let mul: number;
    if (pickGood) {
      const r = rng();
      mul = r < luck.x4 ? 4 : r < luck.x4 + luck.x3 ? 3 : 2;
    } else {
      mul = luck.badFloor + rng() * 0.23; // 0.55 … 0.78 at lv0
    }
    if (pickGood) {
      const applied = 1 + (mul - 1) * (1 + Math.min(capB, chain * per));
      power *= applied;
      chain += 1;
    } else {
      power = Math.max(1, power * mul);
      chain = 0;
    }
  }
  return power;
}

test('pacing: ideal play clears depth 1 wall, careless play usually fails', () => {
  const wall = B.wallHP(1);
  let idealClears = 0;
  let randomClears = 0;
  const N = 300;
  for (let i = 0; i < N; i++) {
    if (simulateStage1('ideal', i + 1) >= wall) idealClears += 1;
    if (simulateStage1('random', i + 1) >= wall) randomClears += 1;
  }
  assert.ok(idealClears / N >= 0.85, `ideal clear rate ${(idealClears / N).toFixed(2)} >= 0.85`);
  assert.ok(randomClears / N <= 0.4, `random clear rate ${(randomClears / N).toFixed(2)} <= 0.4`);
});
