// Cloudflare Worker — «montra» das leituras públicas da página do Campeonato do Algarve (ARVS).
// O público lê os dados daqui; o Worker pede ao Apps Script no máximo 1 vez a cada TTL segundos
// e junta num só os pedidos que chegam ao mesmo tempo. As gravações continuam a ir direto ao Apps Script.
// Colar no editor do Worker (Cloudflare → Workers & Pages → o Worker → Edit code) e carregar em Deploy.

const GAS = 'https://script.google.com/macros/s/AKfycbzvX3U4sCaQrNhnQx5_oWqD-aSc7asEa3oZ8SXG_VVMo3feyjeriha7wPIUAaNEcgS_wg/exec';
const TTL = { publico: 15, historico: 3600 };   // segundos
const memoria = new Map();                       // api -> { t, corpo }
const emCurso = new Map();                       // api -> Promise (junta pedidos simultâneos)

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

function refrescar(api, ctx) {
  if (!emCurso.has(api)) {
    emCurso.set(api, pedirGoogle(api).then((corpo) => {
      memoria.set(api, { t: Date.now(), corpo });
      try { ctx.waitUntil(caches.default.put(new Request('https://cache.arvs/' + api), new Response(corpo, { headers: { 'Cache-Control': 'public, max-age=' + TTL[api] } }))); } catch (e) {}
      return corpo;
    }).finally(() => emCurso.delete(api)));
  }
  return emCurso.get(api);
}

async function obter(api, ctx) {
  const m = memoria.get(api), agora = Date.now();
  if (m && agora - m.t < TTL[api] * 1000) return { corpo: m.corpo, estado: 'HIT' };
  // Cópia com menos de 2 min (ou do histórico): responde já com ela e atualiza em segundo plano.
  if (m && agora - m.t < Math.max(120, TTL[api]) * 1000) { ctx.waitUntil(refrescar(api, ctx).catch(() => {})); return { corpo: m.corpo, estado: 'STALE-OK' }; }
  // Cache do Cloudflare (só funciona se o Worker estiver num domínio próprio; em workers.dev é ignorada)
  const chave = new Request('https://cache.arvs/' + api);
  try { const c = await caches.default.match(chave); if (c) { const corpo = await c.text(); memoria.set(api, { t: agora, corpo }); return { corpo, estado: 'HIT-CF' }; } } catch (e) {}
  try { return { corpo: await refrescar(api, ctx), estado: 'MISS' }; }
  catch (e) { if (m) return { corpo: m.corpo, estado: 'STALE' }; throw e; }   // o Google falhou: serve a última cópia
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const api = new URL(req.url).searchParams.get('api');
    if (req.method !== 'GET' || !TTL[api]) return new Response('{"ok":false,"code":"api"}', { status: 400, headers: Object.assign({ 'Content-Type': 'application/json' }, CORS) });
    try {
      const r = await obter(api, ctx);
      return responde(r.corpo, { 'Cache-Control': 'public, max-age=' + Math.min(TTL[api], 10), 'X-Montra': r.estado });
    } catch (e) {
      return new Response('{"ok":false,"code":"google"}', { status: 502, headers: Object.assign({ 'Content-Type': 'application/json' }, CORS) });
    }
  }
};
