#!/usr/bin/env python3
"""audio/manifest.json から irodori-cpu worker 用 JSONL を作る。

使い方:
  python3 tts/make_jobs.py            # tts/jobs.jsonl を生成
  python3 tts/make_jobs.py --check    # 規則違反（タグ閉じ忘れ等）だけ検査

規則（Irodori-TTS v5 運用ルール）:
  - Voice caption は送らない（参照音声 chara.voice.gguf で声を固定）
  - 1行 = 1話者・1台詞。instructions は Style caption
  - 範囲タグは <soft> <whisper> <slow> <fast> <forceful> <emphasis> <stress> のみ・必ず閉じる
  - 絵文字・日本語タグ・SSML を含まない
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "audio" / "manifest.json"
OUT = ROOT / "tts" / "jobs.jsonl"

RANGE_TAGS = {"soft", "whisper", "slow", "fast", "forceful", "emphasis", "stress"}
EMOJI_RE = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF]")
JP_TAG_RE = re.compile(r"\[[^\]]*[\u3040-\u30ff\u4e00-\u9fff][^\]]*\]")
RANGE_RE = re.compile(r"</?([a-zA-Z]+)>")


def check(text: str, lid: str) -> list[str]:
    errs = []
    if EMOJI_RE.search(text):
        errs.append(f"{lid}: 絵文字")
    if JP_TAG_RE.search(text):
        errs.append(f"{lid}: 日本語タグ")
    stack = []
    for m in RANGE_RE.finditer(text):
        closing, name = m.group(0).startswith("</"), m.group(1)
        if name not in RANGE_TAGS:
            errs.append(f"{lid}: 独自の範囲タグ <{name}>")
            continue
        if not closing:
            stack.append(name)
        else:
            if not stack or stack[-1] != name:
                errs.append(f"{lid}: 閉じタグの不整合 </{name}>")
            else:
                stack.pop()
    if stack:
        errs.append(f"{lid}: 閉じていない範囲タグ {stack}")
    return errs


def main() -> int:
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    voices = data["voices"]
    cfg = data["tts"]
    problems, jobs = [], []
    for lid, line in data["lines"].items():
        text = line["text"]
        problems += check(text, lid)
        if line["voice"] not in voices:
            problems.append(f"{lid}: 未定義の声 {line['voice']}")
        cands = line.get("candidates") or [line["seed"]]
        for seed in cands:
            jobs.append({
                "type": "synthesize",
                "id": f"{lid}_s{seed}",
                "voice": line["voice"],
                "seed": seed,
                "steps": cfg["steps"],
                "cfg_scale_text": cfg["cfg"]["text"],
                "cfg_scale_speaker": cfg["cfg"]["speaker"],
                "cfg_scale_voice_caption": cfg["cfg"]["voice"],
                "cfg_scale_instructions": cfg["cfg"]["style"],
                "cfg_scale_tag": cfg["cfg"]["tag"],
                "instructions": line["style"],
                "text": text,
            })
    if problems:
        print("\n".join(problems))
        return 1
    if "--check" in sys.argv:
        print(f"OK: {len(data['lines'])} 台詞 / {len(jobs)} ジョブ")
        return 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8") as f:
        for j in jobs:
            f.write(json.dumps(j, ensure_ascii=False) + "\n")
    print(f"wrote {OUT} ({len(jobs)} jobs)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
