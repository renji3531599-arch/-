const JP_UNITS = ['万', '億', '兆', '京', '垓', '秭', '穣', '溝', '澗', '正', '載', '極', '恒河沙', '阿僧祇', '那由他', '不可思議', '無量大数'];
const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
const JP_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

const trim = (s) => s.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');

function sig(m, digits = 3) {
  if (m >= 1000) return String(Math.round(m));
  const p = Math.max(0, digits - 1 - Math.floor(Math.log10(m)));
  return trim(m.toFixed(p));
}

/** Pretty display for a log10 magnitude. Returns { num, unit, exp } for split styling. */
export function formatLog(log, opts = {}) {
  if (log === -Infinity) return { num: '0', unit: '', exp: '' };
  if (log < 0) return { num: (Math.pow(10, log) * 100).toFixed(0) + '%', unit: '', exp: '' };
  if (log < 4) {
    return { num: String(Math.round(Math.pow(10, log))), unit: '', exp: '' };
  }
  if (log < 68) {
    let k = Math.floor(log / 4);
    let m = Math.pow(10, log - k * 4);
    if (!Number.isFinite(m)) m = 1;
    if (m >= 9999.995) { m = 1; k += 1; }
    if (k > JP_UNITS.length) {
      const e = Math.floor(log);
      return { num: sig(Math.pow(10, log - e), opts.digits || 3), unit: '', exp: '×10' + sup(e) };
    }
    return { num: sig(m, opts.digits || 3), unit: JP_UNITS[k - 1], exp: '' };
  }
  const e = Math.floor(log);
  return { num: sig(Math.pow(10, log - e), opts.digits || 3), unit: '', exp: '×10' + sup(e) };
}

export function formatLogText(log, opts = {}) {
  const f = formatLog(log, opts);
  return f.exp ? `${f.num}${f.exp}` : `${f.num}${f.unit}`;
}

/** Compact formatting for plain numbers (stardust, distances). */
export function formatNum(n, digits = 3) {
  if (!Number.isFinite(n)) return '∞';
  if (n < 0) return '0';
  if (n < 1000) return String(Math.round(n));
  return formatLogText(Math.log10(n), { digits });
}

export function formatInt(n) {
  if (!Number.isFinite(n)) return '∞';
  return Math.round(n).toLocaleString('en-US');
}

export function formatMult(m, digits = 2) {
  if (!Number.isFinite(m)) return '∞';
  if (m >= 1000) return formatNum(m, 3);
  if (m >= 100) return m.toFixed(0);
  if (m >= 10) return trim(m.toFixed(1));
  return trim(m.toFixed(digits));
}

export function sup(n) {
  return String(n).split('').map((c) => SUP[c] || c).join('');
}

export function jpNum(n) {
  if (n <= 10) return JP_NUM[n] || String(n);
  return String(n);
}

export function formatTime(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}分`;
  return `${Math.floor(m / 60)}時間`;
}

export function formatDepthName(n) {
  const names = ['黎明の回廊', '深碧の海溝', '緋の天路', '白銀の星葬', '終天の玉座'];
  return names[Math.max(0, Math.min(names.length - 1, n - 1))];
}

export function formatDepthJp(n) {
  return ['一', '二', '三', '四', '五'][Math.max(0, Math.min(4, n - 1))];
}
