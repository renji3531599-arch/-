#!/bin/sh
# 仕上げ：WAV(48kHz mono 16bit) → MP3(44.1kHz mono 96kbps, 音量そろえ)
#         → audio/lines/ と manifest 更新 → 100行ごとの zip
# 前提: ffmpeg, python3。worker 出力は tts/raw/<job id>.wav
set -eu
cd "$(dirname "$0")/.."
mkdir -p audio/lines tts/zips

for wav in tts/raw/*.wav; do
  [ -e "$wav" ] || { echo "no wav in tts/raw"; exit 1; }
  id=$(basename "$wav" .wav)
  out="audio/lines/$id.mp3"
  [ -s "$out" ] && continue          # 生成済みは飛ばす（再開可能）
  ffmpeg -y -loglevel error -i "$wav" \
    -af "loudnorm=I=-18:TP=-2:LRA=9" \
    -ar 44100 -ac 1 -b:a 96k "$out"
done

# 台詞ごとの記録（本文・Style caption・seed・使ったファイル）
python3 - <<'EOF'
import json, pathlib
m = json.loads(pathlib.Path("audio/manifest.json").read_text(encoding="utf-8"))
rows = []
for lid, line in m["lines"].items():
    cands = line.get("candidates") or [line["seed"]]
    for seed in cands:
        jid = f"{lid}_s{seed}"
        f = f"audio/lines/{jid}.mp3"
        ok = pathlib.Path(f).exists()
        rows.append({"id": jid, "voice": line["voice"], "seed": seed,
                     "style": line["style"], "text": line["text"],
                     "file": f if ok else None})
        if ok and seed == line["seed"]:
            line["url"] = f
m["ready"] = any(r["file"] for r in rows)
m["record"] = rows
pathlib.Path("audio/manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"{sum(1 for r in rows if r['file'])}/{len(rows)} clips")
EOF

# 100行ごとに zip
python3 - <<'EOF'
import pathlib, zipfile
files = sorted(pathlib.Path("audio/lines").glob("*.mp3"))
for n in range(0, len(files), 100):
    z = pathlib.Path(f"tts/zips/lines_{n//100+1:02d}.zip")
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in files[n:n+100]:
            zf.write(f, f.name)
    print("zip", z)
EOF
