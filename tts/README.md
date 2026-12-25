# 音声パイプライン（Irodori-TTS v5）

このサンドボックスでは huggingface.co と release-assets.githubusercontent.com に接続できず、
irodori-tts のモデルとバイナリを取得できません。そのため **音声は未生成** で、
`audio/manifest.json` の `ready` は `false`、サイトは音声なしで動きます（テキスト表示）。
別の TTS には置き換えていません。

モデルに接続できるマシンで、以下を上から順に行ってください。

## 1. 環境確認
```sh
nproc; free -h; curl -sSI https://huggingface.co
```

## 2. インストール
```sh
curl -fsSL https://raw.githubusercontent.com/nyosegawa/irodori-cpu/main/install.sh | sh
export PATH="$HOME/.local/bin:$PATH"
# 失敗したら
git clone https://github.com/nyosegawa/irodori-cpu && cd irodori-cpu
cmake -B build && cmake --build build -j
```

## 3. モデル
```sh
irodori-cpu pull irodori-tts-v5
irodori-cpu options irodori-tts-v5
```

## 4. 声の見本（キャラごと、2〜4本）
`audio/manifest.json` の `voices.room.caption` / `voices.leak.caption` を使う。Voice caption は声の主だけ。
```sh
irodori-cpu say irodori-tts-v5 --voice none \
  --voice-caption "女性的な、大人の声。中低音域。温かな響き。少し息の混じった、柔らかい質感。" \
  --instructions "落ち着いて、ゆっくり。" \
  --text "[calm, gentle]ここは、あまりにも軽い部屋だ。ドアは、あそこにある。開けたいなら、開ければいい。" \
  --seed 11 -o tts/samples/room_11.wav
# seed を 12, 13 に変えて同様に（leak 側は leak の caption で 21〜23）
```
ユーザーが聴いて1本選ぶまで次へ進まない。

## 5. 声の固定
```sh
irodori-cpu voice --model irodori-tts-v5 tts/samples/room_XX.wav tts/room.voice.gguf
irodori-cpu voice --model irodori-tts-v5 tts/samples/leak_XX.wav tts/leak.voice.gguf
```

## 6. 試し生成
固定した声で、感情の違う3〜5本を作り、生成時間を測る。全体の見積もりを報告し、OK をもらってから 7 へ。

## 7. 全台詞（worker を1回だけ起動）
```sh
python3 tts/make_jobs.py              # tts/jobs.jsonl（規則検査込み）
irodori-cpu worker irodori-tts-v5 --help   # 登録の引数は irodori-cpu/docs/worker.md で確認
# 声を登録してから、jobs.jsonl を1行ずつ流す（生成済みは飛ばす。途中再開はファイル有無で判定）
# 返る chunk（16bit mono 48kHz）を WAV として tts/raw/<id>.wav に保存する
```
voice 名は `room` と `leak`（それぞれ `room.voice.gguf` と `leak.voice.gguf`）。

## 8. 仕上げ
```sh
sh tts/finish.sh
```
- 48kHz WAV → 44.1kHz mono 96kbps MP3（loudnorm で音量そろえ）→ `audio/lines/`
- `audio/manifest.json` に `record`（本文・Style caption・seed・ファイル）を書き、`ready` と各 `url` を更新
- 100行ごとに `tts/zips/lines_NN.zip`

## 直し方（1回に1つだけ変える）
- 棒読み：タグと Style caption を具体的にする。
- 演技が弱い（参照が落ち着きすぎ）：speaker を1下げる。
- 声が似ない：speaker を1上げる。
- 歪み、大げさ：上げた CFG を戻す。

## 禁止
絵文字、日本語タグ、ト書き、SSML、独自の範囲タグ（`<pause>` など）、別 TTS への置き換え、本人の同意がない実在の人の声の模倣。
聴いていないのに「品質OK」と報告しないこと。
