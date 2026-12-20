#!/usr/bin/env python3
"""Build lean woff2 font subsets from the OFL sources used by 星列.

The source TTFs are downloaded from the google/fonts GitHub repository.
Only the glyphs actually present in the interface (plus a safety set)
end up in /public/fonts.
"""
import os, sys, subprocess, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path('/tmp/fontsrc')
OUT = ROOT / 'public' / 'fonts'
OUT.mkdir(parents=True, exist_ok=True)

EXTRA = (
    "0123456789"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    " .,:;!?'\"-–—()[]{}<>/\\|@#$%&*+=×÷−…・、。！？「」『』（）【】〜～ー"
    "⁰¹²³⁴⁵⁶⁷⁸⁹"
    "零一二三四五六七八九十百千万億兆京垓秭穣溝澗正載極恒河沙阿僧祇那由他不可思議無量大数"
    "星列巡行帰還散華撤退天頂星域群衆星霊星門星屑星冠星勲星図強化設定輪廻深淵共鳴星狂"
)

def corpus():
    texts = [EXTRA]
    for p in list(ROOT.glob('src/**/*.js')) + list(ROOT.glob('src/**/*.css')) + [ROOT / 'index.html']:
        try:
            texts.append(p.read_text(encoding='utf-8'))
        except Exception:
            pass
    blob = '\n'.join(texts)
    # unique, keep order
    return ''.join(dict.fromkeys(blob))

def run(cmd):
    print('$', ' '.join(cmd))
    subprocess.run(cmd, check=True)

def pyftsubset(src, out, text, extra_args=None):
    tf = SRC / '_text.txt'
    tf.write_text(text, encoding='utf-8')
    args = [
        sys.executable, '-m', 'fontTools.subset', str(src),
        f'--text-file={tf}',
        '--flavor=woff2',
        f'--output-file={out}',
        '--layout-features=*',
        '--no-hinting',
        '--desubroutinize',
        '--drop-tables+=DSIG',
    ]
    if extra_args:
        args += extra_args
    run(args)

def instance(src, out, wght):
    run([sys.executable, '-m', 'fontTools.varLib.instancer', str(src), f'wght={wght}', '-o', str(out)])

def main():
    text = corpus()
    jp = text
    latin = ''.join(dict.fromkeys(EXTRA + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789SEIRETSUASTRALPROCESSION'))

    jobs = [
        ('ZenKakuGothicNew-Regular.ttf', 'zen-kaku-400.woff2', jp),
        ('ZenKakuGothicNew-Medium.ttf', 'zen-kaku-500.woff2', jp),
        ('ZenKakuGothicNew-Bold.ttf', 'zen-kaku-700.woff2', jp),
        ('ShipporiMincho-Medium.ttf', 'shippori-500.woff2', jp),
        ('ShipporiMincho-Bold.ttf', 'shippori-700.woff2', jp),
    ]
    for src, out, txt in jobs:
        if (SRC / src).exists():
            pyftsubset(SRC / src, OUT / out, txt)
        else:
            print('missing', src)

    # variable fonts -> static instances
    sora = SRC / 'Sora[wght].ttf'
    if sora.exists():
        for w in (300, 500, 600):
            inst = SRC / f'sora-{w}.ttf'
            instance(sora, inst, w)
            pyftsubset(inst, OUT / f'sora-{w}.woff2', latin)
    corm = SRC / 'CormorantGaramond[wght].ttf'
    if corm.exists():
        for w in (500, 600):
            inst = SRC / f'corm-{w}.ttf'
            instance(corm, inst, w)
            pyftsubset(inst, OUT / f'cormorant-{w}.woff2', latin)

    # license
    lic = SRC / 'OFL.txt'
    if lic.exists():
        (OUT / 'OFL.txt').write_text(lic.read_text(encoding='utf-8'), encoding='utf-8')
    print('done')

if __name__ == '__main__':
    main()
