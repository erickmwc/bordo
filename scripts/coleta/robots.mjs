/** Leitura de `robots.txt` (RFC 9309): o que o site permite que um programa abra. */

export function lerRobots(texto, agente) {
  const grupos = [];
  let atual = null;
  let lendoAgentes = false;
  for (const linha of texto.split(/\r?\n/)) {
    const m = linha.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const chave = m[1].toLowerCase();
    if (chave === 'user-agent') {
      if (!lendoAgentes) grupos.push((atual = { agentes: [], regras: [], intervalo: 0 }));
      atual.agentes.push(m[2].toLowerCase());
      lendoAgentes = true;
      continue;
    }
    if (chave === 'sitemap') continue;
    lendoAgentes = false;
    if (!atual) continue;
    if ((chave === 'allow' || chave === 'disallow') && m[2]) {
      atual.regras.push({ permite: chave === 'allow', caminho: m[2] });
    } else if (chave === 'crawl-delay') {
      atual.intervalo = Math.max(atual.intervalo, Number(m[2]) || 0);
    }
  }

  const nome = agente.toLowerCase();
  const nossos = grupos.filter((g) => g.agentes.some((a) => a !== '*' && a && nome.includes(a)));
  const validos = nossos.length > 0 ? nossos : grupos.filter((g) => g.agentes.includes('*'));
  return {
    regras: validos.flatMap((g) => g.regras),
    intervaloS: Math.max(0, ...validos.map((g) => g.intervalo)),
  };
}

const semCodigo = (caminho) => {
  try {
    return decodeURI(caminho);
  } catch {
    return caminho;
  }
};

/** Vale a regra mais longa que combina; em empate, a que permite. */
export function robotsPermite({ regras }, url) {
  const { pathname, search } = new URL(url);
  const alvo = semCodigo(pathname + search);
  let melhor = null;
  for (const regra of regras) {
    const padrao = semCodigo(regra.caminho)
      .replace(/[.+?^{}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\$(?!$)/g, '\\$');
    if (!new RegExp(`^${padrao}`).test(alvo)) continue;
    const tamanho = regra.caminho.length;
    if (!melhor || tamanho > melhor.tamanho || (tamanho === melhor.tamanho && regra.permite)) {
      melhor = { tamanho, permite: regra.permite };
    }
  }
  return melhor?.permite ?? true;
}
