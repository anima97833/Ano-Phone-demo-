/* 页面里的 fetch('../api/tiaoxiang/…') 接到这里。三种情况：
   1. 被 TiaoXiang.mount 嵌进同源页面：用父页面那个 bench（接入方的存档、模型、事件）
   2. 地址带 ?api=…：转发给接入方自己的后端
   3. 单独打开：自己建一个 bench，存浏览器，模型用设置页填的 */
(function () {
  const Q = new URLSearchParams(location.search);
  const remote = Q.get('api');
  let host = null;
  try { if (parent !== window && parent.TiaoXiang && parent.TiaoXiang.bench) host = parent.TiaoXiang.bench; } catch (e) {}
  // file:// 协议下 iframe 无法直接读取 parent.TiaoXiang，走 postMessage RPC 透传给宿主 bench
  const useParentRpc = !host && !remote && parent !== window && Q.get('embed') === '1';
  if (useParentRpc) {
    const pending = {};
    let seq = 0;
    const thumbsCache = {};
    window.addEventListener('message', e => {
      const d = e && e.data;
      if (!d || d.source !== 'tiaoxiang-rpc-res' || !pending[d.reqId]) return;
      const entry = pending[d.reqId];
      clearTimeout(entry.timer);
      delete pending[d.reqId];
      if (d.thumbs && typeof d.thumbs === 'object') Object.assign(thumbsCache, d.thumbs);
      entry.resolve({ status: d.status || 200, body: d.body });
    });
    host = {
      thumbs: thumbsCache,
      handle(path, method, body) {
        return new Promise((resolve, reject) => {
          const reqId = 'tx_rpc_' + Date.now() + '_' + (++seq);
          const timer = setTimeout(() => {
            delete pending[reqId];
            reject(new Error('调香台宿主通信超时'));
          }, 90000);
          pending[reqId] = { resolve, reject, timer };
          parent.postMessage({ source: 'tiaoxiang-rpc', reqId, path, method, body }, '*');
        });
      }
    };
  }
  const standalone = !host && !remote;
  if (standalone) {
    let cfg = null;
    try { cfg = JSON.parse(localStorage.getItem('tiaoxiang-writer') || 'null'); } catch (e) {}
    host = TiaoXiang.createBench({ data: TiaoXiang.data, writer: TiaoXiang.createWriter(cfg), seed: 'demo', onEvent(ev) { if (ev.type === 'error') window.dispatchEvent(new CustomEvent('tiaoxiang-error', { detail: ev.message })); } });
  }
  // 页面之间跳转带上 theme、api、embed
  TiaoXiang.keep = (page, extra) => {
    const q = new URLSearchParams();
    ['theme', 'api', 'embed'].forEach(k => { if (Q.get(k)) q.set(k, Q.get(k)); });
    const s = q.toString() + (extra ? (q.toString() ? '&' : '') + extra : '');
    return page + (s ? '?' + s : '');
  };
  TiaoXiang.host = host;
  TiaoXiang.standalone = standalone;
  TiaoXiang.tell = msg => { try { if (parent !== window) parent.postMessage(Object.assign({ source: 'tiaoxiang' }, msg), '*'); } catch (e) {} };
  const real = window.fetch.bind(window);
  window.fetch = async function (u, o) {
    const s = String(u), i = s.indexOf('api/tiaoxiang/');
    if (i < 0) return real(u, o);
    const path = s.slice(i + 14).split('?')[0];
    if (remote) return real(remote.replace(/\/+$/, '') + '/' + path, o);
    const method = (o && o.method) || 'GET';
    let body = null;
    if (o && o.body instanceof Blob) body = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(o.body); });
    else if (o && o.body) { try { body = JSON.parse(o.body); } catch (e) { body = {}; } }
    const r = await host.handle(path, method, body);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };
  TiaoXiang.thumbOf = id => (host && host.thumbs && host.thumbs[id]) || (remote ? remote.replace(/\/+$/, '') + '/thumb/' + id : '');
})();
