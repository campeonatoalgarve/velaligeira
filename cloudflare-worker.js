// Cloudflare Worker — «montra» das leituras públicas da página do Campeonato do Algarve (ARVS).
// O público lê os dados daqui; o Worker pede ao Apps Script no máximo 1 vez a cada TTL segundos
// e junta num só os pedidos que chegam ao mesmo tempo. As gravações continuam a ir direto ao Apps Script.
// Colar no editor do Worker (Cloudflare → Workers & Pages → o Worker → Edit code) e carregar em Deploy.
// Opcional, mas recomendado (versão de 16/12/2026): «cópia sempre quente».
//  1. Storage & Databases → KV → Create namespace «DADOS».
//  2. No Worker: Settings → Bindings → Add → KV namespace: Variable name «KV», namespace «DADOS».
//  3. No Worker: Settings → Trigger events (Triggers) → Add Cron Trigger: «* * * * *» (de minuto a minuto).
//  O Worker vai buscar os dados públicos ao Google a cada minuto e guarda-os no KV (só grava quando mudam).
//  Assim, quem abre a página nunca espera pelo Google (cerca de 2,5 s). Sem o KV ligado, funciona como antes.

const GAS = 'https://script.google.com/macros/s/AKfycbzvX3U4sCaQrNhnQx5_oWqD-aSc7asEa3oZ8SXG_VVMo3feyjeriha7wPIUAaNEcgS_wg/exec';
const TTL = { publico: 15, historico: 3600 };   // segundos
const memoria = new Map();                       // api -> { t, corpo }
const emCurso = new Map();                       // api -> Promise (junta pedidos simultâneos)
const noKV = new Map();                          // api -> último corpo que este Worker sabe estar no KV

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const responde = (corpo, extra) => new Response(corpo, { headers: Object.assign({
  'Content-Type': 'application/json; charset=utf-8' }, CORS, extra || {}) });

// Pedido ao Google com «reservas»: alguns pedidos ficam pendurados do lado do Google;
// se não houver resposta em 4 s lança outro em paralelo (até 3), e usa o primeiro que chegar.
function pedirGoogle(api) {
  return new Promise((ok, falha) => {
    let feito = false, falhas = 0;
    const ESPERA = [0, 4000, 9000];
    ESPERA.forEach((ms) => setTimeout(() => {
      if (feito) return;
      fetch(GAS + '?api=' + api, { redirect: 'follow' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then((t) => { JSON.parse(t); if (!feito) { feito = true; ok(t); } })
        .catch((e) => { if (++falhas >= ESPERA.length && !feito) { feito = true; falha(e); } });
    }, ms));
    setTimeout(() => { if (!feito) { feito = true; falha(new Error('sem resposta')); } }, 25000);
  });
}

// Guarda no KV só quando o conteúdo mudou (o plano gratuito permite 1000 gravações por dia).
async function gravarKV(api, corpo, env) {
  if (!env || !env.KV || api !== 'publico') return;
  try {
    if (!noKV.has(api)) noKV.set(api, await env.KV.get(api));
    if (noKV.get(api) === corpo) return;
    await env.KV.put(api, corpo);
    noKV.set(api, corpo);
  } catch (e) {}
}

function refrescar(api, ctx, env) {
  if (!emCurso.has(api)) {
    emCurso.set(api, pedirGoogle(api).then((corpo) => {
      memoria.set(api, { t: Date.now(), corpo });
      try { ctx.waitUntil(gravarKV(api, corpo, env)); } catch (e) {}
      try { ctx.waitUntil(caches.default.put(new Request('https://cache.arvs/' + api), new Response(corpo, { headers: { 'Cache-Control': 'public, max-age=' + TTL[api] } }))); } catch (e) {}
      return corpo;
    }).finally(() => emCurso.delete(api)));
  }
  return emCurso.get(api);
}

async function obter(api, ctx, env) {
  const m = memoria.get(api), agora = Date.now();
  if (m && agora - m.t < TTL[api] * 1000) return { corpo: m.corpo, estado: 'HIT' };
  // Cópia com menos de 2 min (ou do histórico): responde já com ela e atualiza em segundo plano.
  if (m && agora - m.t < Math.max(120, TTL[api]) * 1000) { ctx.waitUntil(refrescar(api, ctx, env).catch(() => {})); return { corpo: m.corpo, estado: 'STALE-OK' }; }
  // Cópia do KV (atualizada de minuto a minuto pelo Cron): responde já com ela e atualiza em segundo plano.
  if (env && env.KV && api === 'publico') {
    try {
      const k = await env.KV.get(api);
      if (k) {
        noKV.set(api, k);
        if (!m) memoria.set(api, { t: agora - TTL[api] * 1000, corpo: k });   // conta como «a precisar de atualizar»
        ctx.waitUntil(refrescar(api, ctx, env).catch(() => {}));
        return { corpo: k, estado: 'KV' };
      }
    } catch (e) {}
  }
  // Cache do Cloudflare (só funciona se o Worker estiver num domínio próprio; em workers.dev é ignorada)
  const chave = new Request('https://cache.arvs/' + api);
  try { const c = await caches.default.match(chave); if (c) { const corpo = await c.text(); memoria.set(api, { t: agora, corpo }); return { corpo, estado: 'HIT-CF' }; } } catch (e) {}
  try { return { corpo: await refrescar(api, ctx, env), estado: 'MISS' }; }
  catch (e) { if (m) return { corpo: m.corpo, estado: 'STALE' }; throw e; }   // o Google falhou: serve a última cópia
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const api = new URL(req.url).searchParams.get('api');
    if (req.method !== 'GET' || !TTL[api]) return new Response('{"ok":false,"code":"api"}', { status: 400, headers: Object.assign({ 'Content-Type': 'application/json' }, CORS) });
    try {
      const r = await obter(api, ctx, env);
      return responde(r.corpo, { 'Cache-Control': 'public, max-age=' + Math.min(TTL[api], 10), 'X-Montra': r.estado });
    } catch (e) {
      return new Response('{"ok":false,"code":"google"}', { status: 502, headers: Object.assign({ 'Content-Type': 'application/json' }, CORS) });
    }
  },
  // Cron (de minuto a minuto): mantém a cópia do KV atualizada, mesmo sem visitas.
  async scheduled(evento, env, ctx) {
    if (!env || !env.KV) return;
    ctx.waitUntil(refrescar('publico', ctx, env).catch(() => {}));
  }
};
