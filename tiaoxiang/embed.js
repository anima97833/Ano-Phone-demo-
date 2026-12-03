/* 嵌进你自己的前端：
   <script src="/tiaoxiang/embed.js"></script>
   const bench = await TiaoXiang.mount('#box', { page: 'shelf', writer, storage, onEvent });
   文档：docs/INTEGRATION.md */
(function () {
  const self_ = document.currentScript;
  const BASE = self_ ? self_.src.replace(/[^/]*$/, '') : './';
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + src; s.onload = ok; s.onerror = () => no(new Error('读不到 ' + src)); document.head.appendChild(s); });
  const TX = window.TiaoXiang = window.TiaoXiang || {};
  let loaded = null;
  TX.load = () => loaded || (loaded = (async () => {
    await load('data/bundle.js'); await load('src/engine.js'); await load('src/core.js'); await load('src/writer.js');
  })());
  // opts：page 'shelf'|'make'|'settings'、theme 'auto'|'light'|'night'、writer、storage、onEvent、seed、writerConfig、api（走你自己的后端时填它，其余不用传）
  TX.mount = async function (target, opts = {}) {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) throw new Error('mount：找不到 ' + target);
    await TX.load();
    TX._onEvent = opts.onEvent || null;
    if (!opts.api && !TX.bench) {
      const writer = opts.writer || TX.createWriter(opts.writerConfig);
      TX.bench = TX.createBench({
        data: TX.data,
        writer,
        storage: opts.storage,
        seed: opts.seed || 'none',
        onEvent: ev => {
          if (typeof TX._onEvent === 'function') {
            try { TX._onEvent(ev); } catch (err) { console.error('[调香台] onEvent 出错', err); }
          }
        }
      });
      await TX.bench.ready;
    }
    const f = document.createElement('iframe');
    const q = new URLSearchParams();
    if (opts.theme) q.set('theme', opts.theme);
    if (opts.api) q.set('api', opts.api);
    q.set('embed', '1');
    f.src = BASE + 'web/' + (opts.page || 'shelf') + '.html?' + q;
    f.allow = 'clipboard-write';
    f.style.cssText = 'border:0;width:100%;height:100%;display:block';
    el.appendChild(f);
    const onMsg = async e => {
      if (e.source !== f.contentWindow || !e.data) return;
      if (e.data.source === 'tiaoxiang-rpc' && TX.bench) {
        const { reqId, path, method, body } = e.data;
        try {
          const r = await TX.bench.handle(path, method, body);
          f.contentWindow && f.contentWindow.postMessage({
            source: 'tiaoxiang-rpc-res',
            reqId,
            status: r && r.status ? r.status : 200,
            body: r ? r.body : null,
            thumbs: (TX.bench && TX.bench.thumbs) ? TX.bench.thumbs : {}
          }, '*');
        } catch (err) {
          f.contentWindow && f.contentWindow.postMessage({
            source: 'tiaoxiang-rpc-res',
            reqId,
            status: 500,
            body: { error: String((err && err.message) || err || 'RPC error') },
            thumbs: (TX.bench && TX.bench.thumbs) ? TX.bench.thumbs : {}
          }, '*');
        }
        return;
      }
      if (e.data.source !== 'tiaoxiang') return;
      if (opts.onEvent) { try { opts.onEvent({ type: e.data.type, ...e.data }); } catch (err) { console.error('[调香台] onEvent 出错', err); } }
    };
    window.addEventListener('message', onMsg);
    return { bench: TX.bench || null, frame: f, destroy() { window.removeEventListener('message', onMsg); f.remove(); } };
  };
})();
