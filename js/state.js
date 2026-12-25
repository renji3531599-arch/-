// 状態の永続化（進行度・梯子外し・真エンド）
const KEY = "heya_state_v1";

const BASE_ENDINGS = ["exit", "stay", "blueprint", "break", "dialogue"];

function defaults() {
  return {
    seen: {},            // 回収済みエンド
    ladderPulled: false, // 梯子（進行カウンター）を外したか
    sandboxVisited: false,
    trueSeen: false,
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return Object.assign(defaults(), JSON.parse(raw));
  } catch (e) {
    return defaults();
  }
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
}

export function markEnding(s, id) {
  s.seen[id] = true;
  if (id === "true") s.trueSeen = true;
  save(s);
}

export function baseSeenCount(s) {
  return BASE_ENDINGS.filter((e) => s.seen[e]).length;
}

export function allBaseSeen(s) {
  return BASE_ENDINGS.every((e) => s.seen[e]);
}

export function reset() {
  const d = defaults();
  save(d);
  return d;
}

export { BASE_ENDINGS };
