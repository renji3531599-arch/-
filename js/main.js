import { voice } from "./audio.js";
import {
  load, save, markEnding, baseSeenCount, allBaseSeen, reset,
} from "./state.js";
import { ENDINGS, SCENES, wakeLines } from "./scenes.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const choicesEl = $("choices");
const hud = $("hud");
const counterEl = $("counter");
const doorEl = $("door");
const hiddenEl = $("hidden");
const ladderEl = $("ladder");
const hintEl = $("hint");
const startEl = $("start");

let state = load();
let skip = false;
let idleTimer = null;
let doorClicks = [];
let current = null;

// ---------- ユーティリティ ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function fadeIn(e, delay = 0) {
  e.style.opacity = "0";
  e.style.transform = "translateY(6px)";
  requestAnimationFrame(() => {
    e.style.transition = `opacity 1.1s ease ${delay}s, transform 1.1s ease ${delay}s`;
    e.style.opacity = "1";
    e.style.transform = "translateY(0)";
  });
}

function clearStage() {
  stage.innerHTML = "";
  choicesEl.innerHTML = "";
  doorEl.style.display = "none";
  hiddenEl.style.display = "none";
  hintEl.textContent = "";
}

function flashHint(text) {
  hintEl.textContent = text;
  hintEl.classList.add("show");
  clearTimeout(flashHint._t);
  flashHint._t = setTimeout(() => hintEl.classList.remove("show"), 2600);
}

// ---------- 台詞の提示 ----------
async function reveal(lines) {
  skip = false;
  for (const id of lines) {
    const p = el("p", "line");
    p.textContent = voice.plain(id);
    stage.appendChild(p);
    fadeIn(p);
    if (skip) continue;
    await voice.speak(id);
  }
}

function showChoices(list) {
  choicesEl.innerHTML = "";
  for (const c of list) {
    const b = el("button", "choice", c.label);
    b.addEventListener("click", () => {
      voice.blip();
      if (c.action) { doSandboxAction(c.action); return; }
      go(c.goto);
    });
    choicesEl.appendChild(b);
    fadeIn(b, 0.15 * choicesEl.children.length);
  }
}

// ---------- HUD ----------
function updateHud() {
  const n = baseSeenCount(state);
  if (state.ladderPulled) {
    counterEl.textContent = "足場：なし";
    counterEl.classList.add("dissolved");
  } else {
    counterEl.textContent = `出口 ${n}/5`;
    counterEl.classList.remove("dissolved");
  }
}

// ---------- 梯子（進行カウンター）を外す演出 ----------
function playLadderAnimation() {
  return new Promise((resolve) => {
    ladderEl.innerHTML = "";
    ladderEl.style.display = "block";
    // 2本の縦木＋複数の横木
    const left = el("div", "rail");
    const right = el("div", "rail");
    ladderEl.appendChild(left);
    ladderEl.appendChild(right);
    for (let i = 0; i < 6; i++) {
      const r = el("div", "rung");
      r.style.top = `${12 + i * 14}%`;
      ladderEl.appendChild(r);
    }
    requestAnimationFrame(() => {
      ladderEl.classList.add("show");
      // 少し揺らしてから、外れる
      setTimeout(() => ladderEl.classList.add("fall"), 700);
      setTimeout(() => {
        ladderEl.classList.remove("show", "fall");
        ladderEl.style.display = "none";
        resolve();
      }, 1900);
    });
  });
}

// ---------- シーン描画 ----------
async function renderLinear(id) {
  const sc = SCENES[id];
  clearStage();
  current = id;
  if (sc.mark) markEnding(state, sc.mark);
  if (sc.sandbox) state.sandboxVisited = true, save(state);
  updateHud();

  if (id === "ladder") {
    await renderLadder(sc);
    return;
  }
  if (id === "gallery") {
    renderGallery();
    return;
  }

  if (sc.lines && sc.lines.length) await reveal(sc.lines);
  if (id === "true") voice.chord();
  showChoices(sc.choices || []);
}

async function renderLadder(sc) {
  // 1,2 を話してから梯子を外す演出、そのあと 3
  await reveal(["ladder_1", "ladder_2"]);
  state.ladderPulled = true;
  save(state);
  updateHud();
  await playLadderAnimation();
  await reveal(["ladder_3"]);
  showChoices(sc.choices || []);
}

function renderGallery() {
  clearStage();
  current = "gallery";
  updateHud();
  const title = el("p", "line gallery-title", "— 目録 —");
  stage.appendChild(title);
  fadeIn(title);
  for (const e of ENDINGS) {
    const seen = !!state.seen[e.id];
    const row = el("button", "gallery-row" + (seen ? "" : " locked"));
    row.innerHTML = `<span class="g-label">${seen ? e.label : "？？？"}</span><span class="g-desc">${seen ? e.desc : "まだ、出会っていない。"}</span>`;
    if (seen) {
      row.addEventListener("click", () => { voice.blip(); go(e.id === "true" ? "true" : e.id); });
    }
    stage.appendChild(row);
    fadeIn(row, 0.06 * stage.children.length);
  }
  const resetBtn = el("button", "choice danger", "進捗を消す（初めから）");
  resetBtn.addEventListener("click", () => {
    state = reset();
    flashHint("消した。また、軽い部屋から。");
    go("wake");
  });
  choicesEl.appendChild(resetBtn);
  fadeIn(resetBtn, 0.2);
}

// ---------- ハブ（wake）----------
async function renderWake() {
  // 梯子外しのトリガー
  if (baseSeenCount(state) >= 3 && !state.ladderPulled) {
    await renderLinear("ladder");
    return;
  }
  clearStage();
  current = "wake";
  updateHud();
  await reveal(wakeLines(state));

  // 選択肢の組み立て
  const list = [{ label: "ドアを開ける", goto: "exit" }];
  if (state.ladderPulled && !state.seen.dialogue) {
    list.push({ label: "（部屋に、答える）", goto: "dialogue" });
  }
  if (state.ladderPulled && allBaseSeen(state)) {
    list.push({ label: "（ここにいる）", goto: "sandbox" });
  }
  showChoices(list);

  // ドア（視覚的アフォーダンス＋スパムで破綻）
  doorEl.style.display = "block";
  doorEl.onclick = () => onDoorClick();

  // 隠し要素：余白を撫でる → 設計
  if (!state.seen.blueprint) {
    hiddenEl.style.display = "block";
    hiddenEl.onclick = () => {
      voice.blip();
      go("blueprint");
    };
  }

  // アイドル：何もしないと滞在
  resetIdle();
}

function onDoorClick() {
  voice.blip();
  const now = Date.now();
  doorClicks.push(now);
  doorClicks = doorClicks.filter((t) => now - t < 2600);
  doorEl.classList.remove("wobble");
  void doorEl.offsetWidth;
  doorEl.classList.add("wobble");
  if (doorClicks.length >= 6 && !state.seen.break) {
    doorClicks = [];
    voice.glitch();
    go("break");
    return;
  }
  // 単発クリックは「開ける」と同じ
  if (doorClicks.length === 1) {
    // すぐは開けず、ダブル扱いを避けるため選択肢経由を促す
  }
}

function resetIdle() {
  clearTimeout(idleTimer);
  if (state.seen.stay) return; // もう見たら不要
  idleTimer = setTimeout(() => {
    if (current === "wake" && !state.seen.stay) {
      voice.blip();
      go("stay");
    }
  }, 45000);
}

// ---------- サンドボックス（全エンド後の「できること」）----------
function doSandboxAction(kind) {
  if (kind === "moveDoor") {
    doorEl.style.display = "block";
    doorEl.onclick = () => { voice.blip(); flashHint("ドアは、もう開いている。"); };
    doorEl.style.left = (20 + Math.random() * 55) + "%";
    flashHint("ドアの位置が変わった。");
  } else if (kind === "light") {
    const hues = ["#0b0b0d", "#0d0c12", "#100c0a", "#0a0d0c"];
    document.body.style.background = hues[Math.floor(Math.random() * hues.length)];
    flashHint("明かりの色が変わった。");
  } else if (kind === "write") {
    const words = ["ありがとう", "またくる", "ここにいた", "軽い"];
    const w = el("div", "wall-word", words[Math.floor(Math.random() * words.length)]);
    w.style.left = (10 + Math.random() * 70) + "%";
    w.style.top = (25 + Math.random() * 50) + "%";
    stage.appendChild(w);
    fadeIn(w);
    flashHint("壁に、何か書いた。");
  }
}

// ---------- ディスパッチ ----------
function go(id) {
  clearTimeout(idleTimer);
  if (SCENES[id]) {
    renderLinear(id);
  } else if (id === "wake") {
    renderWake();
  }
}

// ---------- グローバル入力 ----------
stage.addEventListener("click", () => { skip = true; });
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { skip = true; }
});

$("indexBtn").addEventListener("click", () => { voice.blip(); go("gallery"); });
$("muteBtn").addEventListener("click", () => {
  const m = !voice.muted;
  voice.setMuted(m);
  $("muteBtn").textContent = m ? "♪̸" : "♪";
});

// メタな合図：URL に #source があれば設計エンドへ（気づいた人向け）
if (location.hash === "#source" && !state.seen.blueprint) {
  // 起動後に発動
  window.__metaSource = true;
}

// ---------- 起動 ----------
async function boot() {
  await voice.init();
  $("begin").addEventListener("click", () => {
    voice.startAmbient();
    startEl.classList.add("gone");
    setTimeout(() => (startEl.style.display = "none"), 1200);
    if (window.__metaSource) { go("blueprint"); }
    else { go("wake"); }
  });
  if (window.__metaSource) flashHint("…#source だね。");
}

boot();
