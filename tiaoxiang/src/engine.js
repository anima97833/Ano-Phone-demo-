/* 调香判定：纯函数，不碰页面也不碰存档。输入配方，输出闻到了什么。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.TiaoXiang = root.TiaoXiang || {}).createEngine = factory().createEngine;
})(typeof self !== 'undefined' ? self : this, function () {
  const LAY = { 前: ['前', '前中'], 中: ['前中', '中', '中尾'], 尾: ['中尾', '尾'] };
  const RANK = ['变身', '成景', '和弦', '点睛', '托举', '定住', '压住', '打架', '结构', '放多'];
  const LIMIT_SCALE = 2;
  const MAX_DROPS = 99, MAX_KINDS = 30;

  class BenchError extends Error {}

  // 四舍六入五成双：跟 Python 的 round 一样，算出来的分钟数才对得上测试答案
  const pyRound = x => {
    const f = Math.floor(x), d = x - f;
    if (d > .5) return f + 1;
    if (d < .5) return f;
    return f % 2 === 0 ? f : f + 1;
  };
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const pairKey = (x, y) => [x, y].sort(cmp).join('+');

  function createEngine({ chords, mats }) {
    // mats：() => { 名字: 料 }，这样用户自己写的料也算得进来
    function normRec(rec) {
      const M = mats(), out = {};
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) throw new BenchError('配方不对');
      for (const [k0, v] of Object.entries(rec)) {
        const k = String(k0).trim(), n = Math.trunc(Number(v));
        if (!Number.isFinite(n)) throw new BenchError(`${k} 的滴数不对`);
        if (n <= 0) continue;
        if (n > MAX_DROPS) throw new BenchError(`${k} 一次最多 ${MAX_DROPS} 滴`);
        if (!M[k]) throw new BenchError(`料库里没有「${k}」`);
        out[k] = n;
      }
      const keys = Object.keys(out).sort(cmp);
      if (!keys.length) throw new BenchError('配方是空的');
      if (keys.length > MAX_KINDS) throw new BenchError(`一瓶最多 ${MAX_KINDS} 味`);
      return Object.fromEntries(keys.map(k => [k, out[k]]));
    }

    // 同样的料和比例算同一个：6:2 等于 3:1，3:1 和 3:2 不算
    function rkeyOf(rec) {
      const g = Object.values(rec).reduce(gcd);
      return Object.keys(rec).sort(cmp).map(k => `${k}:${rec[k] / g}`).join('|');
    }

    function shape(items, T) {
      const out = [], L = new Set(items.map(i => i.m.层)), has = (...a) => a.some(x => L.has(x));
      const add = (id, line, names = [], type = '结构') => out.push({ key: 'st:' + id, type, names: [...names], line });
      const n = items.length;
      if (n >= 2 && has('前') && has('尾') && !has('前中', '中', '中尾')) add('断层', '前面散了以后中间是空的，隔好一阵尾调才上来。');
      if (n >= 2 && !has('中', '中尾', '尾')) add('全前调', '开头很热闹，没多久就什么都没了。');
      if (n >= 2 && !has('前', '前中', '中')) add('全尾调', '一开始闷着，要等皮肤热了才有味道，但能留一整天。');
      if (n >= 9) add('太杂', '味道太多了，像商场一楼，每一味都闻不清。');
      if (n >= 3 && new Set(items.map(i => i.m.类)).size === 1) add('一条线', '全在一族里，干净，也有点单。');
      if (n >= 5 && n < 9 && has('前', '前中') && has('中', '中尾') && has('尾')) add('接上了', '前中后都接上了，没有断的地方。');
      for (const i of items) if (i.m.强 >= 5 && i.d === 1 && T >= 10) add('点睛:' + i.m.名, `${i.m.名}只放了一滴，闻不出它，但少了它整瓶就平了。`, [i.m.名], '点睛');
      return out;
    }

    // pairs：模型判过存下来的两味 { 'a+b': {type, line} }，没接模型就是空的
    function analyse(rec, pairs = {}) {
      const M = mats();
      const T = Object.values(rec).reduce((a, b) => a + b, 0);
      const items = Object.entries(rec).filter(([n]) => M[n])
        .map(([n, d]) => ({ m: M[n], d, share: d / T, w: d * M[n].强 }))
        .sort((a, b) => b.w - a.w);
      const fired = chords.CHORDS.filter(c => c.need.every(n => n in rec))
        .map(c => ({ key: c.id, type: c.type, names: [...c.need], line: c.line }));
      const names = items.map(i => i.m.名);
      const covered = (x, y) => fired.some(f => f.names.includes(x) && f.names.includes(y));
      for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
        const k = pairKey(names[a], names[b]), p = pairs[k];
        if (p && p.type !== 'none' && !covered(names[a], names[b])) fired.push({ key: 'pair:' + k, type: p.type, names: k.split('+'), line: p.line });
      }
      // 标签规则只看每味前两个标签，一瓶最多说三条
      const tag = (i, t) => (i.m.签 || []).slice(0, 2).includes(t);
      const hits = [];
      for (const k of chords.RULES) {
        const A = items.filter(i => tag(i, k.a));
        if (!A.length) continue;
        const B = k.b === '*' ? items.filter(i => i !== A[0]) : items.filter(i => tag(i, k.b) && i !== A[0]);
        if (!B.length) continue;
        const x = A[0].m.名, y = B[0].m.名;
        if (covered(x, y)) continue;
        if (k.type === '打架' && A[0].share + B[0].share < .4) continue;
        hits.push({ k, x, y, score: A[0].share + B[0].share + (k.type === '打架' ? .5 : 0) });
      }
      let boost = 1;
      for (const h of hits.sort((a, b) => b.score - a.score).slice(0, 3)) {
        boost = Math.max(boost, h.k.boost || 1);
        fired.push({ key: h.k.id + ':' + [h.x, h.y].sort(cmp).join('+'), type: h.k.type, names: [h.x, h.y], line: h.k.line });
      }
      fired.push(...shape(items, T));
      const over = [];
      for (const i of items) {
        if (T >= 3 && i.d >= 2 && i.share > Math.min(1, Number(i.m.上限 || 1) * LIMIT_SCALE)) {
          over.push(i.m.名);
          fired.push({ key: 'over:' + i.m.名, type: '放多', names: [i.m.名], line: i.m.放多 || '放多了，它把别的都盖住了。' });
        }
      }
      const rank = t => { const r = RANK.indexOf(t); return r < 0 ? 99 : r; };
      fired.sort((a, b) => rank(a.type) - rank(b.type));
      return { items, fired, over, boost, T };
    }

    function verdict(a) {
      const F = a.fired, typ = (...t) => F.some(f => t.includes(f.type));
      if (a.over.length >= 2) return '说实话，别喷。';
      if (typ('打架') && typ('变身', '成景', '和弦', '点睛')) return '有好闻的地方，也有两味在打架。';
      if (typ('打架')) return '说实话，别喷。';
      if (a.over.length) return '放多了一味，还能喷，但它把别的都盖住了。';
      if (F.some(f => f.key === 'st:太杂')) return '太杂了，减几味。';
      if (F.some(f => f.key === 'st:断层')) return '能喷，但中间断了。';
      if (typ('变身', '成景', '和弦', '点睛')) return '这瓶好。';
      if (typ('压住')) return '能喷，但有一味出不来。';
      if (F.length) return '不错，再添一味可能更好。';
      return '能喷，但没什么意思。';
    }

    // 没有模型时的三段：拿料自己的句子拼。某段没有料就是 null
    function linesPlain(a) {
      const used = new Set(), out = [];
      for (const l of ['前', '中', '尾']) {
        const cand = a.items.filter(i => LAY[l].includes(i.m.层));
        if (!cand.length) { out.push(null); continue; }
        const t = cand.find(i => !used.has(i.m.名)) || cand[0], n = t.m.名;
        if (a.over.includes(n) && !used.has('o' + n)) {
          used.add('o' + n); used.add(n);
          out.push(t.m.放多 || t.m.闻);
        } else if (used.has(n)) {
          out.push(t.m.变 || n + '还在，淡了一点。');
        } else {
          used.add(n);
          out.push(t.m.闻);
        }
      }
      return out;
    }

    // 三段各走到第几分钟（从喷上算）。某段没有料，那段长度是 0
    function stagesOf(a) {
      const lay = ls => a.items.filter(i => ls.includes(i.m.层)).map(i => i.m.留分钟);
      const end = Math.max(...a.items.map(i => i.m.留分钟)) * a.boost;
      const fr = lay(LAY.前), md = lay(LAY.中), tl = lay(LAY.尾);
      let t1 = fr.length ? Math.min(Math.max(...fr), 90) : 0;
      let t2 = md.length ? Math.max(t1 + 20, Math.min(Math.max(...md), 480)) : t1;
      let t3;
      if (tl.length) t3 = Math.max(t2 + 30, end);
      else if (md.length) t2 = t3 = Math.max(t2, end);
      else t1 = t2 = t3 = Math.max(t1, end);
      return [pyRound(t1), pyRound(t2), pyRound(t3)];
    }

    const stageAt = (st, minutes) => { for (let i = 0; i < st.length; i++) if (minutes < st[i]) return i; return 3; };
    const lastsText = st => (st[2] < 90 ? `上身大约 ${pyRound(st[2] / 5) * 5} 分钟` : `上身大约 ${pyRound(st[2] / 60)} 小时`);
    const presetOf = r => chords.PRESETS.find(p => {
      const a = Object.keys(p.rec), b = Object.keys(r);
      return a.length === b.length && a.every(k => p.rec[k] === r[k]);
    }) || null;

    return { normRec, rkeyOf, pairKey, analyse, verdict, linesPlain, stagesOf, stageAt, lastsText, presetOf };
  }

  return { createEngine, BenchError };
});
