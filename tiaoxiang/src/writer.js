/* 闻的文字走小模型。这里只管「把一段话发给模型、拿回文字」，换哪家都不影响判定。
   writer 就是一个函数：async ({ system, user, signal }) => string。接入方也可以自己传一个。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else Object.assign(root.TiaoXiang = root.TiaoXiang || {}, factory());
})(typeof self !== 'undefined' ? self : this, function () {
  // kind：anthropic 是 Messages API，openai 是 OpenAI 兼容的 chat/completions
  const PROVIDERS = {
    off: { label: '不用模型', kind: 'off' },
    anthropic: { label: 'Anthropic', kind: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-haiku-5-5' },
    openai: { label: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', model: '' },
    deepseek: { label: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    siliconflow: { label: '硅基流动', kind: 'openai', baseUrl: 'https://api.siliconflow.cn/v1', model: '' },
    openrouter: { label: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: '' },
    ollama: { label: 'Ollama（本机）', kind: 'openai', baseUrl: 'http://localhost:11434/v1', model: '', noKey: true },
    custom: { label: '自定义（OpenAI 兼容）', kind: 'openai', baseUrl: '', model: '' },
  };

  async function errorOf(r) {
    let d = '';
    try { const j = await r.clone().json(); d = (j.error && (j.error.message || j.error)) || j.message || ''; } catch (e) { d = await r.text().catch(() => ''); }
    return new Error(`模型接口返回 ${r.status}${d ? '：' + String(d).slice(0, 200) : ''}`);
  }

  async function callAnthropic(cfg, { system, user, signal }) {
    const body = { model: cfg.model, max_tokens: 2000, system, messages: [{ role: 'user', content: user }] };
    if (/^claude-(haiku|sonnet|opus|fable)-5/.test(cfg.model)) body.output_config = { effort: 'low' }; // 写几句气味不用想很久
    const r = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/v1/messages', {
      method: 'POST', signal, body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true', // Key 在用户自己的浏览器里，直连才需要；公开部署请走自己的后端
      },
    });
    if (!r.ok) throw await errorOf(r);
    const d = await r.json();
    if (d.stop_reason === 'refusal') throw new Error('模型拒绝了这一段');
    return (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  }

  async function callOpenAI(cfg, { system, user, signal }) {
    const send = extra => fetch(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST', signal,
      headers: Object.assign({ 'content-type': 'application/json' }, cfg.apiKey ? { authorization: 'Bearer ' + cfg.apiKey } : {}),
      body: JSON.stringify(Object.assign({ model: cfg.model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, extra)),
    });
    let r = await send({ max_tokens: 900 });
    if (r.status === 400) { // 有的新模型只认 max_completion_tokens
      const t = await r.clone().text();
      if (/max_completion_tokens/.test(t)) r = await send({ max_completion_tokens: 900 });
    }
    if (!r.ok) throw await errorOf(r);
    const d = await r.json();
    return String((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || '').trim();
  }

  // cfg：{ provider, baseUrl, apiKey, model }。provider 是 off 或没填全，返回 null（判定照常，文字用料自己的句子）
  function createWriter(cfg) {
    if (!cfg || !cfg.provider || cfg.provider === 'off') return null;
    const P = PROVIDERS[cfg.provider] || PROVIDERS.custom;
    const c = { baseUrl: cfg.baseUrl || P.baseUrl, apiKey: cfg.apiKey || '', model: cfg.model || P.model };
    if (!c.baseUrl || !c.model || (!c.apiKey && !P.noKey)) return null;
    return args => (P.kind === 'anthropic' ? callAnthropic : callOpenAI)(c, args);
  }

  return { PROVIDERS, createWriter };
});
