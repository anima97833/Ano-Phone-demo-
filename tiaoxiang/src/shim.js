/* 页面里的 fetch('../api/tiaoxiang/…') 接到这里。三种情况：
   1. 被 TiaoXiang.mount 嵌进同源页面：用父页面那个 bench（接入方的存档、模型、事件）
   2. 地址带 ?api=…：转发给接入方自己的后端
   3. 单独打开：自己建一个 bench，存浏览器，模型用设置页填的 */
(function () {
  const Q = new URLSearchParams(location.search);
  const remote = Q.get('api');
  let host = null;
  try { if (parent !== window && parent.TiaoXiang && parent.TiaoXiang.bench) host = parent.TiaoXiang.bench; } catch (e) {}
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
