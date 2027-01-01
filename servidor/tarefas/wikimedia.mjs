/**
 * Consultas às bases da Wikimedia dentro das regras de uso: um pedido por vez, com pausa, contato
 * no cabeçalho e espera sempre que o site pedir (https://wikitech.wikimedia.org/wiki/Robot_policy).
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { USER_AGENT } from './fotos.mjs';

export const TITLES_PER_REQUEST = 50;
const ATTEMPTS = 6;
/**
 * `maxlag` pede para o site nos recusar quando estiver atrasado. Na Wikidata o atraso conta também
 * o do serviço de consultas e pode durar horas: depois de esperar, uma leitura pequena segue sem ele.
 */
const ATTEMPTS_WITH_MAXLAG = 2;
const MAX_WAIT_MS = 120_000;
const MAX_CONTINUATIONS = 10;

/** A busca vive ocupada em horários de pico; quem chama decide se segue sem ela. */
export class SearchBusy extends Error {}

export function createWikimedia({ fetchImpl = fetch, wait = sleep, intervalMs = 1500 } = {}) {
  let requests = 0;

  async function ask(host, params) {
    let reason;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      await wait(intervalMs);
      requests += 1;
      let waitMs = 5000 * (attempt + 1);
      try {
        const res = await fetchImpl(`https://${host}/w/api.php`, {
          method: 'POST',
          headers: { 'User-Agent': USER_AGENT },
          body: new URLSearchParams({
            format: 'json',
            formatversion: '2',
            ...(attempt < ATTEMPTS_WITH_MAXLAG ? { maxlag: '5' } : {}),
            ...params,
          }),
          signal: AbortSignal.timeout(60_000),
        });
        waitMs = Math.max(waitMs, (Number(res.headers.get('retry-after')) || 0) * 1000);
        if (res.ok) {
          const body = await res.json();
          if (!body.error) return body;
          reason = body.error.code;
          if (/search.*(busy|error)/.test(reason)) throw new SearchBusy(reason);
          // Pedido errado não melhora com insistência
          if (!/maxlag|ratelimited|readonly|internal/.test(reason)) break;
        } else {
          reason = `HTTP ${res.status}`;
          await res.body?.cancel();
          if (res.status !== 429 && res.status < 500) break;
        }
      } catch (err) {
        if (err instanceof SearchBusy) throw err;
        reason = err.message;
      }
      await wait(Math.min(waitMs, MAX_WAIT_MS));
    }
    throw new Error(`${host} não respondeu (${reason})`);
  }

  return {
    ask,
    /** Páginas de um `action=query`, juntando as continuações. */
    async pages(host, params) {
      try {
        return await this.pagesRaw(host, params);
      } catch (err) {
        if (!params.iiurlwidth || !/urlparamnormal/.test(err.message)) throw err;
        // Um arquivo defeituoso derruba o lote inteiro: lista sem miniatura e isola o culpado
        const { iiurlwidth: _, ...semMiniatura } = params;
        const { pages, redirects } = await this.pagesRaw(host, semMiniatura);
        const props = Object.fromEntries(
          Object.entries(params).filter(([k]) => /^(prop|ii|colimit)/.test(k)),
        );
        const buscar = async (titles) => {
          if (titles.length === 0) return [];
          try {
            return (await this.pagesRaw(host, { titles: titles.join('|'), ...props })).pages;
          } catch (e) {
            if (!/urlparamnormal/.test(e.message)) throw e;
            if (titles.length === 1) return [];
            const meio = Math.ceil(titles.length / 2);
            return [...(await buscar(titles.slice(0, meio))), ...(await buscar(titles.slice(meio)))];
          }
        };
        const achadas = [];
        const titulos = pages.filter((x) => !x.missing).map((x) => x.title);
        for (const lote of inBatches(titulos, 50)) achadas.push(...(await buscar(lote)));
        return { pages: achadas, redirects };
      }
    },
    async pagesRaw(host, params) {
      const pages = new Map();
      const redirects = [];
      let next = {};
      for (let i = 0; next && i < MAX_CONTINUATIONS; i++) {
        const body = await ask(host, { action: 'query', ...params, ...next });
        for (const page of body.query?.pages ?? []) {
          pages.set(page.title, { ...pages.get(page.title), ...page });
        }
        redirects.push(...(body.query?.normalized ?? []), ...(body.query?.redirects ?? []));
        next = body.continue;
      }
      return { pages: [...pages.values()], redirects };
    },
    get requests() {
      return requests;
    },
  };
}

export function inBatches(items, size = TITLES_PER_REQUEST) {
  const batches = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}
