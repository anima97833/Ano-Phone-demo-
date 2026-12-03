/* 调香台的后端：存档、封瓶、喷、配合簿。浏览器和 Node 都能跑，不碰页面。
   createBench({ data, storage, writer, onEvent, seed }) 之后：
   - bench.handle(path, method, body) 给页面用，路由见 docs/INTEGRATION.md
   - bench.smell / seal / spray / note / review ... 给接入方直接调 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else (root.TiaoXiang = root.TiaoXiang || {}).createBench = factory({ createEngine: root.TiaoXiang.createEngine, BenchError: null }).createBench;
})(typeof self !== 'undefined' ? self : this, function (engineMod) {
  const FORMAT = 1, USES = 100, SLOTS = 28, DEPOT = -1, FACE_MINE = 1, FACE_DONE = 5, BACK = 45000;
  const STAGE = ['前调', '中调', '尾调'];
  const MINE = '我加的';
  const DEFAULT_FACES = ['常喷的', '我调的', '心头好', '带回来的', '还没舍得喷', '用完了的'];
  const NAME_BAD = /[\r\n\t|:：+\[\]#《》]/;
  const SMELL_SYS = `你在写一瓶香水闻起来是什么样。只写气味本身：像什么、哪里变了。不写人的情绪、不写故事、不写「仿佛」「宛如」这种词，不用排比，不评价好坏。
每段一两句，加起来不超过 90 字，中文。给你的「事实」是这瓶确实发生的事（打架、放多、断层就老实写出来，难闻就写难闻）。
另外判一下给你的几对料放在一起会怎样：type 只能是 和弦 / 托举 / 压住 / 打架 / none（没什么特别的就 none），line 一句话写闻到的。
只输出 JSON：{"前":"…","中":"…","尾":"…","pairs":[{"a":"料","b":"料","type":"…","line":"…"}]}。某段没有料就写 null。`;

  const pad = n => String(n).padStart(2, '0');
  const clip = (s, n) => String(s == null ? '' : s).replace(/\s*\n\s*/g, ' ').trim().slice(0, n);
  const jsonIn = s => { const i = s.indexOf('{'), j = s.lastIndexOf('}'); return i >= 0 && j > i ? JSON.parse(s.slice(i, j + 1)) : {}; };

  class BenchError extends Error {}

  function localStore(key) {
    return {
      load() { return localStorage.getItem(key); },
      save(text) { localStorage.setItem(key, text); },
    };
  }

  const DEMO = [
    { name: '雨前', face: 0, rec: { 湿石头: 3, 梅雨季的墙: 2, 橡木苔: 1 }, spec: ['flask', 'ball', 'pearl', 'oval', 'white', 'ribbon'], rv: '石板和墙都是潮的，还没下。', notes: ['下雨天等车', '开会之前', ''] },
    { name: '旧书店', face: 0, rec: { 旧书页: 3, 钢笔墨水: 2, 橡木: 1 }, spec: ['square', 'stack', 'wood', 'pharm', 'cream', ''], rv: '木头和纸，留得很久。', notes: ['周末没出门'] },
    { name: '晒被子', face: 0, rec: { 晒过的棉被: 3, 白麝香: 1, 甜橙: 1 }, spec: ['round', 'bud', 'rose', 'arch', 'blush', 'foot'] },
    { name: '白茶与盐', face: 1, rec: { 白茶: 3, 海盐: 1, 白麝香: 1 }, spec: ['column', 'gem', 'silver', 'bookmark', 'mist', 'band'], rv: '干净，有一点咸。' },
    { name: '第二杯', face: 1, rec: { 冷掉的咖啡: 2, 鲜奶油: 1, 可可: 1 }, spec: ['carafe', 'cork', 'wood', 'lab', 'white', 'chain'] },
    { name: '冷杉', face: 1, rec: { 冷杉香脂: 3, 松针: 1, 雪的味道: 1 }, spec: ['obelisk', 'spire', 'bronze', 'plate', 'pine', ''] },
    { name: '末班车', face: 3, rec: { 地铁隧道的风: 2, 冷烟灰: 1, 铁栏杆: 1 }, spec: ['hex', 'drop', 'silver', 'ticket', 'mist', ''] },
    { name: '没寄的信', face: 2, rec: { 封蜡: 2, 信封的胶水: 1, 旧书页: 1 }, spec: ['heart', 'cork', 'rose', 'wax', 'blush', 'ribbon'] },
    { name: '夏夜', face: 4, rec: { 夏夜的蚊香: 1, 三伏天的西瓜皮: 2, 割过的青草: 1 }, spec: ['moon', 'star', 'gold', 'stamp', 'butter', ''] },
  ];

  function createBench(opts = {}) {
    const data = opts.data;
    if (!data) throw new Error('createBench 要传 data（data/bundle.js）');
    const storage = opts.storage === undefined ? localStore('tiaoxiang-save') : opts.storage;
    const onEvent = opts.onEvent || (() => {});
    const now = opts.now || (() => Date.now() / 1000);
    let writer = opts.writer || null;

    const BASE = {};
    data.mats.forEach(m => { BASE[m.名] = m; });
    let MATS = BASE;
    const engine = (engineMod.createEngine)({ chords: data.chords, mats: () => MATS });
    let S = null;
    const thumbs = {};

    let quiet = false; // 摆示范瓶的时候不算玩家做的事
    const emit = (type, detail) => { if (quiet) return; try { onEvent(Object.assign({ type }, detail)); } catch (e) { console.error('[调香台] onEvent 出错', e); } };

    function fresh() {
      return { format: FORMAT, seq: 0, lseq: 0, bottles: [], wear: null, book: [], mine: [], smell: {}, pair: {}, faces: DEFAULT_FACES.slice(), notices: [] };
    }
    function reindex() {
      MATS = Object.assign({}, BASE);
      (S.mine || []).forEach(m => { MATS[m.名] = m; });
    }
    let locked = false; // 存档读不了的时候不写，免得把用户原来的盖掉；导入或者清空才解开
    function persist() {
      if (!storage) return;
      if (locked) { emit('error', { message: '存档读不了，这回改的不会存。原来的没动：更新调香台，或者在设置里导入、全部清空' }); return; }
      try {
        const r = storage.save(JSON.stringify(S));
        if (r && r.catch) r.catch(e => { console.error('[调香台] 存档没存上', e); emit('error', { message: '存档没存上：' + e.message }); });
      } catch (e) {
        console.error('[调香台] 存档没存上', e);
        emit('error', { message: '存档没存上：' + e.message });
      }
    }
    function adopt(o) {
      if (!o || typeof o !== 'object' || !Array.isArray(o.bottles)) throw new BenchError('这不是调香台的存档');
      if ((o.format || 0) > FORMAT) throw new BenchError('这份存档比现在的版本新，先更新调香台');
      S = Object.assign(fresh(), o);
      if (!Array.isArray(S.faces) || S.faces.length !== 6) S.faces = DEFAULT_FACES.slice();
      reindex();
    }

    const tintOf = m => data.chords.TINT[m.类] || data.chords.TINT[MINE];
    const tintsOf = a => a.items.slice(0, 2).map(i => tintOf(i.m));
    const dupOf = k => S.bottles.find(b => b.rkey === k && !b.demo) || null;
    const freeSlot = f => { const u = new Set(S.bottles.filter(b => b.face === f).map(b => b.slot)); for (let i = 0; i < SLOTS; i++) if (!u.has(i)) return i; return -1; };
    const fmtAt = t => { const d = new Date(t * 1000); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

    function nameOk(v, what, most) {
      v = (typeof v === 'string' ? v : '').trim();
      if (NAME_BAD.test(v)) throw new BenchError(`${what}里不能有换行和 | : + [ ] # 《》`);
      if ([...v].length > most) throw new BenchError(`${what}最多 ${most} 个字`);
      return v;
    }

    function cleanSpec(spec) {
      const o = data.bottle, s = {};
      ['shape', 'capKind', 'cap', 'accent', 'labK', 'paper', 'deco', 'ribbon'].forEach(k => { if (spec && spec[k] != null) s[k] = spec[k]; });
      if (!o.shapes[s.shape]) throw new BenchError('没有这种瓶身：' + s.shape);
      if (!o.caps[s.capKind]) throw new BenchError('没有这种瓶盖：' + s.capKind);
      if (!o.tones[s.cap]) throw new BenchError('没有这种瓶盖颜色：' + s.cap);
      if (!o.labels[s.labK]) throw new BenchError('没有这种标签：' + s.labK);
      if (!o.labels[s.labK].pap.includes(s.paper)) s.paper = o.labels[s.labK].pap[0];
      if (!o.accents.includes(s.accent)) s.accent = o.accents[0];
      if (s.deco && !o.decos[s.deco]) throw new BenchError('没有这种配饰：' + s.deco);
      return s;
    }

    // 占比最重的三味里，还没判过、也没被手写配合盖住的两两组合
    function unjudged(a) {
      const names = a.items.slice(0, 3).map(i => i.m.名), out = [];
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        const k = engine.pairKey(names[i], names[j]);
        if (!S.pair[k] && !a.fired.some(f => f.names.includes(names[i]) && f.names.includes(names[j]))) out.push([names[i], names[j]]);
      }
      return out;
    }

    async function ask(system, user) {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      let timer;
      const stop = new Promise((_, no) => { timer = setTimeout(() => { if (ctl) ctl.abort(); no(new Error('模型 45 秒没回')); }, opts.writerTimeout || BACK); });
      try { return await Promise.race([writer({ system, user, signal: ctl && ctl.signal }), stop]); } finally { clearTimeout(timer); }
    }

    // 模型写三段、判没判过的几对。同一配方只写一次。没接模型或者没写成，用料自己的句子
    async function writeLines(k, a) {
      const plain = engine.linesPlain(a), have = S.smell[k], need = unjudged(a);
      if (have && !need.length) return { lines: have, fresh: false };
      if (!writer) return { lines: have || plain, fresh: false };
      const desc = a.items.map(i => `- ${i.m.名}（${i.d} 滴，${i.m.层}调）：${i.m.闻} 过一阵：${i.m.变 || '没什么变化'}`).join('\n');
      const facts = a.fired.map(f => `- ${f.type}：${f.line}`).join('\n') || '- 没碰上什么';
      const u = `这瓶的料：\n${desc}\n\n事实：\n${facts}\n\n要判的几对：${need.map(x => x.join(' + ')).join('、') || '没有'}\n` +
        `这几段没有料，写 null：${['前', '中', '尾'].filter((_, i) => plain[i] === null).join('、') || '没有'}`;
      let d;
      try {
        d = jsonIn(await ask(SMELL_SYS, u));
      } catch (e) {
        console.error('[调香台] 模型没写成', e);
        emit('error', { message: '模型没写成：' + e.message });
        return { lines: have || plain, fresh: false, problem: e.message };
      }
      const ln = (v, p) => (p === null || !v || /^(null|none)$/i.test(String(v).trim()) ? p : String(v).trim().slice(0, 160));
      const lines = have || ['前', '中', '尾'].map((l, i) => ln(d[l], plain[i]));
      S.smell[k] = lines;
      let fresh = false;
      const ok = new Set(need.map(([x, y]) => engine.pairKey(x, y)));
      for (const p of Array.isArray(d.pairs) ? d.pairs : []) {
        if (!p || typeof p !== 'object') continue;
        const key = engine.pairKey(String(p.a), String(p.b));
        if (!ok.has(key)) continue;
        const type = ['和弦', '托举', '压住', '打架'].includes(p.type) ? p.type : 'none';
        S.pair[key] = { type, line: clip(p.line, 80) };
        fresh = fresh || type !== 'none';
      }
      ok.forEach(key => { if (!S.pair[key]) S.pair[key] = { type: 'none', line: '' }; }); // 模型漏了的算没什么特别，别回回再问
      return { lines, fresh };
    }

    async function linesFor(r, k) {
      const pre = engine.presetOf(r);
      let a = engine.analyse(r, S.pair);
      if (pre && pre.hand) return { a, lines: pre.hand, pre };
      const w = await writeLines(k, a);
      if (w.fresh) a = engine.analyse(r, S.pair);
      return { a, lines: w.lines, pre, problem: w.problem };
    }

    function unlock(fired) {
      const got = new Set(), t = now();
      fired.forEach(f => {
        if (!S.book.some(b => b.key === f.key)) { S.book.push({ key: f.key, type: f.type, names: f.names, line: f.line, at: t }); got.add(f.key); }
      });
      if (got.size) emit('unlocked', { keys: [...got] });
      return got;
    }

    function pub(b) {
      const d = new Date(b.made * 1000);
      return { id: b.id, no: pad(b.id).padStart(3, '0'), name: b.name, src: b.src, craftedBy: b.craftedBy || null, date: `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, y: String(d.getFullYear()),
        uses: b.uses, n: b.lines, reach: 3, rv: b.rv, spec: b.spec, face: b.face, slot: b.slot, demo: !!b.demo, recipe: b.rec, verdict: b.verdict, stages: b.stages, thumb: !!thumbs[b.id],
        log: b.log.map(e => ({ id: e.id, n: e.n, at: fmtAt(e.at), ts: e.at, t: e.t, meta: e.meta })) };
    }

    function tick() {
      const w = S.wear;
      if (!w) return;
      const b = S.bottles.find(x => x.id === w.bottle);
      if (!b) { S.wear = null; return; }
      const cur = engine.stageAt(b.stages, (now() - w.at) / 60);
      if (cur <= w.stage) return;
      if (cur >= 3) {
        S.notices.push(`身上的《${b.name}》散了`);
        emit('stage', { bottle: pub(b), stage: null, smell: null });
        S.wear = null;
        return;
      }
      w.stage = cur;
      S.notices.push(`身上的《${b.name}》到${STAGE[cur]}了` + (b.lines[cur] ? `：${b.lines[cur]}` : ''));
      emit('stage', { bottle: pub(b), stage: STAGE[cur], smell: b.lines[cur] || null });
    }

    function wearing() {
      const w = S.wear, b = w && S.bottles.find(x => x.id === w.bottle);
      if (!b) return null;
      const i = engine.stageAt(b.stages, (now() - w.at) / 60);
      if (i >= 3) return null;
      return { id: b.id, name: b.name, stage: STAGE[i], tint: b.spec.tint[0], at: w.at, until: w.at + b.stages[2] * 60 };
    }

    /* ---------- 对外的动作 ---------- */
    async function smell(rec) {
      const r = engine.normRec(rec), k = engine.rkeyOf(r);
      const { a, lines, pre, problem } = await linesFor(r, k);
      const st = engine.stagesOf(a), got = unlock(a.fired), d = dupOf(k);
      persist();
      return { rkey: k, rec: r, lines, verdict: (pre && pre.verdict) || engine.verdict(a), lasts: engine.lastsText(st), stages: st,
        fired: a.fired.map(f => Object.assign({}, f, { fresh: got.has(f.key) })), boost: a.boost, name: (pre && pre.name) || '',
        dup: d ? { id: d.id, name: d.name } : null, tint: tintsOf(a), model: !!writer, problem: problem || null };
    }

    async function seal(rec, name, spec, extra = {}) {
      const r = engine.normRec(rec), k = engine.rkeyOf(r);
      name = nameOk(name, '名字', 8);
      if (!name) throw new BenchError('这瓶要有名字');
      const d = dupOf(k);
      if (d) throw new BenchError(`这个配方已经做过了，是《${d.name}》。每瓶独一无二，不能再做`);
      const s = cleanSpec(spec || {});
      let a, lines, pre = null;
      if (Array.isArray(extra.lines) && extra.lines.length >= 3) {
        a = engine.analyse(r, S.pair);
        lines = extra.lines.slice(0, 3).map(x => (x ? String(x).trim().slice(0, 120) : null));
      } else {
        const res = await linesFor(r, k);
        a = res.a; lines = res.lines; pre = res.pre;
      }
      if (dupOf(k)) throw new BenchError('这个配方刚刚被做掉了，换一个');
      s.tint = tintsOf(a); s.own = 1;
      let face = extra.face != null ? extra.face : FACE_MINE, slot = freeSlot(face);
      if (slot < 0) { face = DEPOT; slot = DEPOT; }
      const b = { id: ++S.seq, name, src: extra.src || '我调的', rec: r, rkey: k, lines, stages: engine.stagesOf(a), verdict: clip(extra.verdict, 120) || (pre && pre.verdict) || engine.verdict(a),
        fired: a.fired, spec: s, rv: clip(extra.review, 400), made: now(), face, slot, uses: USES, log: [] };
      if (extra.craftedBy && typeof extra.craftedBy === 'object') b.craftedBy = extra.craftedBy;
      if (extra.demo) b.demo = true;
      S.bottles.push(b);
      unlock(a.fired);
      persist();
      const out = pub(b);
      if (!extra.demo) emit('sealed', { bottle: out });
      return { id: b.id, no: out.no, name, face, slot, src: b.src, bottle: out };
    }

    function find(id) {
      const b = S.bottles.find(x => x.id === Number(id));
      if (!b) throw new BenchError(`没有 ${id} 这瓶`);
      return b;
    }

    function spray(id, extra = {}) {
      const b = find(id);
      if (b.uses <= 0) throw new BenchError(`《${b.name}》用完了`);
      const t = now(), e = { id: ++S.lseq, n: b.log.length + 1, at: t, t: clip(extra.note, 120) };
      if (extra.meta !== undefined) e.meta = extra.meta; // 接入方自己的东西（谁喷的、喷在谁身上……），原样存原样还
      b.log.push(e); b.uses--;
      if (b.uses === 0 && b.face !== FACE_DONE && b.face !== DEPOT) {
        const s2 = freeSlot(FACE_DONE);
        if (s2 >= 0) { b.face = FACE_DONE; b.slot = s2; } else { b.face = DEPOT; b.slot = DEPOT; }
      }
      S.wear = { bottle: b.id, log: e.id, at: t, stage: engine.stageAt(b.stages, 0) };
      persist();
      const out = pub(b);
      emit('sprayed', { bottle: out, log: out.log[out.log.length - 1] });
      return { log: e.id, n: e.n, uses: b.uses, face: b.face, slot: b.slot, id: b.id, bottle: out };
    }

    function note(id, logId, text) {
      const b = find(id), e = b.log.find(x => x.id === Number(logId));
      if (!e) throw new BenchError('没有这一下');
      e.t = clip(text, 120);
      persist();
      emit('noted', { bottle: pub(b), log: { id: e.id, n: e.n, t: e.t } });
      return { bottle: pub(b) };
    }

    function review(id, text) {
      const b = find(id);
      b.rv = clip(text, 400);
      persist();
      emit('reviewed', { bottle: pub(b) });
      return { bottle: pub(b) };
    }

    function move(id, face, slot) {
      const x = find(id);
      face = Number(face); slot = Number(slot);
      if (face === DEPOT) { x.face = DEPOT; x.slot = DEPOT; persist(); return { id: x.id, face: DEPOT, slot: DEPOT, bumped: null }; }
      if (!(face >= 0 && face < 6 && slot >= 0 && slot < SLOTS)) throw new BenchError('没有这个位子');
      if ((x.uses <= 0) !== (face === FACE_DONE)) throw new BenchError(face === FACE_DONE ? '用完了的才放那一面' : '用完了，只能放「用完了的」或库房');
      const o = S.bottles.find(y => y.face === face && y.slot === slot && y.id !== x.id);
      if (o) { o.face = DEPOT; o.slot = DEPOT; }
      x.face = face; x.slot = slot;
      persist();
      return { id: x.id, face, slot, bumped: o ? o.id : null };
    }

    function setFaces(names) {
      if (!Array.isArray(names) || names.length !== 6) throw new BenchError('架子一共六面');
      const v = names.map((n, i) => nameOk(n, '这一面的名字', 8) || DEFAULT_FACES[i]);
      S.faces = v;
      persist();
      return { faces: v };
    }

    function addMat(b) {
      const name = nameOk(b.name, '料的名字', 12);
      if (!name) throw new BenchError('名字要 1 到 12 个字');
      if (MATS[name]) throw new BenchError(`已经有「${name}」了`);
      const layer = ['前', '前中', '中', '中尾', '尾'].includes(b.layer) ? b.layer : '中';
      const LM = { 前: 30, 前中: 90, 中: 150, 中尾: 300, 尾: 600 };
      const m = { 名: name, 层: layer, 留分钟: LM[layer], 强: Math.max(1, Math.min(5, Math.round(+b.power) || 3)), 闻: clip(b.smell, 200), 变: clip(b.change, 200) || '过一阵淡下去',
        来历: clip(b.origin, 200), 放多: '太冲，把别的都盖住了。', 上限: .3, 签: [], 类: MINE, 真实: false, form: b.form, by: 'me', src: '' };
      S.mine.push(m); reindex();
      persist();
      emit('material', { material: m });
      return m;
    }

    function removeMat(name) {
      if (S.bottles.some(b => name in b.rec)) throw new BenchError('有瓶子用了这味，不能拿掉');
      S.mine = S.mine.filter(m => m.名 !== name); reindex();
      persist();
      return { ok: 1 };
    }

    const KEEP = ['名', '层', '留分钟', '强', '闻', '变', '来历', '类', '真实', 'form', 'art', 'by', 'src'];
    const matsPub = () => Object.values(MATS).map(m => Object.fromEntries(KEEP.filter(k => k in m).map(k => [k, m[k]])));
    const shelf = () => ({ bottles: S.bottles.map(pub), wear: wearing(), faces: S.faces });
    const state = () => { const notes = S.notices.splice(0); if (notes.length) persist(); return { me: wearing(), notes }; };
    const exportSave = () => JSON.stringify(Object.assign({}, S, { exportedAt: new Date(now() * 1000).toISOString() }), null, 1);
    const importSave = text => { adopt(typeof text === 'string' ? JSON.parse(text) : text); locked = false; persist(); return { bottles: S.bottles.length }; };
    const resetAll = async seedDemo => { locked = false; S = fresh(); reindex(); for (const k of Object.keys(thumbs)) delete thumbs[k]; if (seedDemo) await seedDemos(); persist(); return { ok: 1 }; };
    const clearDemos = () => { S.bottles = S.bottles.filter(b => !b.demo); persist(); return { bottles: S.bottles.length }; };

    async function seedDemos() {
      const w = writer; writer = null; // 示范瓶不花模型的钱
      const { book, smell, notices } = S; // 也不替玩家解锁配合、不占这些配方的文字
      S.book = JSON.parse(JSON.stringify(book)); S.smell = {}; S.notices = [];
      quiet = true;
      try {
        for (const d of DEMO) {
          const [shape, capKind, cap, labK, paper, deco] = d.spec;
          const r = await seal(d.rec, d.name, { shape, capKind, cap, accent: 'gold', labK, paper, deco }, { demo: true, src: '示范', face: d.face, review: d.rv });
          (d.notes || []).forEach(n => spray(r.id, { note: n }));
        }
        S.wear = null;
      } finally { writer = w; quiet = false; S.book = book; S.smell = smell; S.notices = notices; }
    }

    const ready = (async () => {
      let text = null;
      if (storage) {
        try { text = await storage.load(); } catch (e) { console.error('[调香台] 存档读不出来', e); emit('error', { message: '存档读不出来：' + e.message }); }
      }
      if (text) {
        try { adopt(JSON.parse(text)); return; } catch (e) { console.error('[调香台] 存档坏了，这回从空的开始，原来的没动', e); emit('error', { message: '存档坏了：' + e.message }); }
        S = fresh(); reindex(); locked = true;
        return;
      }
      S = fresh(); reindex();
      if (opts.seed === 'demo') { await seedDemos(); persist(); }
    })();

    /* ---------- 页面走的路由 ---------- */
    async function route(path, method, b) {
      if (path === 'mats') return { mats: matsPub(), tint: data.chords.TINT, book: S.book };
      if (path === 'options') return data.bottle;
      if (path === 'state') return state();
      if (path === 'shelf') return shelf();
      if (path.startsWith('bottle/')) return pub(find(path.slice(7)));
      if (path === 'smell') return smell(b.rec);
      if (path === 'seal') return seal(b.rec, b.name, b.spec, { src: b.src, craftedBy: b.craftedBy, lines: b.lines, verdict: b.verdict, review: b.review });
      if (path === 'spray') return spray(b.id, { note: b.note, meta: b.meta });
      if (path === 'note') return note(b.id, b.log, b.text);
      if (path === 'review') return review(b.id, b.text);
      if (path === 'move') return move(b.id, b.face, b.slot);
      if (path === 'faces') return setFaces(b.names);
      if (path === 'export') return { text: exportSave() };
      if (path === 'import') return importSave(b.text);
      if (path === 'reset') return resetAll(!!b.demo);
      if (path === 'clear-demos') return clearDemos();
      if (path.startsWith('thumb/') && method === 'POST') { thumbs[+path.slice(6)] = b; return { ok: 1 }; }
      if (path === 'mat' && method === 'DELETE') return removeMat(b.name);
      if (path === 'mat') return addMat(b);
      throw new BenchError('没有这个接口：' + path);
    }

    async function handle(path, method = 'GET', body = null) {
      await ready;
      try {
        tick();
        const r = await route(path, method, body || {});
        return { status: 200, body: r === undefined ? null : r };
      } catch (e) {
        if (e instanceof BenchError || (engineMod.BenchError && e instanceof engineMod.BenchError) || e.constructor.name === 'BenchError') return { status: 400, body: { ok: false, error: e.message } };
        console.error('[调香台]', e);
        return { status: 500, body: { ok: false, error: '出错了：' + e.message } };
      }
    }

    const guard = fn => async (...a) => { await ready; tick(); return fn(...a); };
    return {
      ready, handle, thumbs,
      setWriter(w) { writer = w; },
      smell: guard(smell), seal: guard(seal), spray: guard(spray), note: guard(note), review: guard(review), move: guard(move),
      addMaterial: guard(addMat), removeMaterial: guard(removeMat), setFaces: guard(setFaces),
      shelf: guard(shelf), state: guard(state), materials: guard(matsPub), book: guard(() => S.book.slice()),
      exportSave: guard(exportSave), importSave: guard(importSave), reset: guard(resetAll), clearDemos: guard(clearDemos),
    };
  }

  return { createBench };
});
