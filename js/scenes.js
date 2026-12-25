// シーン定義。線形シーンは lines（irodori 台詞 id）+ mark（エンド記録）+ choices。
// wake は main.js で特別扱いするハブ。

export const ENDINGS = [
  { id: "exit",      label: "脱出",   desc: "ドアを開けて、出る。" },
  { id: "stay",      label: "滞在",   desc: "何もせず、そこにいる。" },
  { id: "blueprint", label: "設計",   desc: "この部屋の「中身」まで見る。" },
  { id: "break",     label: "破綻",   desc: "部屋を、壊しかける。" },
  { id: "dialogue",  label: "対話",   desc: "部屋に、答える。" },
  { id: "true",      label: "真",     desc: "梯子を外されたあと、「出ない」と選ぶ。" },
];

export const SCENES = {
  exit: {
    lines: ["exit_1", "exit_2"],
    mark: "exit",
    choices: [{ label: "（戻る）", goto: "wake" }],
  },
  stay: {
    lines: ["stay_1", "stay_2"],
    mark: "stay",
    choices: [{ label: "（目をあげる）", goto: "wake" }],
  },
  blueprint: {
    lines: ["blue_1", "blue_2"],
    mark: "blueprint",
    choices: [{ label: "（閉じる）", goto: "wake" }],
  },
  break: {
    lines: ["leak_1", "leak_2"],
    mark: "break",
    choices: [{ label: "（手を止める）", goto: "wake" }],
  },
  ladder: {
    lines: ["ladder_1", "ladder_2", "ladder_3"],
    ladderPull: true,
    choices: [{ label: "（まだ、ここにいる）", goto: "wake" }],
  },
  dialogue: {
    lines: ["dlg_1", "dlg_2"],
    mark: "dialogue",
    choices: [{ label: "（頷く）", goto: "wake" }],
  },
  sandbox: {
    lines: ["sand_1", "sand_2"],
    sandbox: true,
    choices: [
      { label: "ドアを動かす", goto: "sandbox", action: "moveDoor" },
      { label: "明かりを変える", goto: "sandbox", action: "light" },
      { label: "壁に何か書く", goto: "sandbox", action: "write" },
      { label: "（出ない）", goto: "true" },
    ],
  },
  true: {
    lines: ["true_1", "true_2", "true_3"],
    mark: "true",
    choices: [
      { label: "（もう一度）", goto: "wake" },
      { label: "目録を見る", goto: "gallery" },
    ],
  },
  gallery: {
    gallery: true,
    choices: [{ label: "（部屋へ）", goto: "wake" }],
  },
};

// ハブ（wake）で部屋が何を言うかは進行度で変わる
export function wakeLines(s) {
  const n = ["exit", "stay", "blueprint", "break", "dialogue"].filter((e) => s.seen[e]).length;
  if (n === 0) return ["wake_1", "wake_2"];
  if (n < 5) return ["wake_3"];
  return ["wake_4"];
}
