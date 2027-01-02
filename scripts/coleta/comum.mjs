/** Peças usadas pelos comandos de coleta (`coleta:descobrir`, `coleta:baixar`, `coleta:conferir`...). */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CAMPOS = ['funcionando', 'horario', 'precoAdulto', 'endereco', 'reserva', 'acesso'];

/** Problema que a pessoa resolve (arquivo, opção ou nome errado): mostra só a mensagem. */
export class ErroDeUso extends Error {}

/**
 * Lê `<CC>` e as opções. `--pasta` troca `data/coleta/<CC>` por outra pasta, para ensaios; nesse
 * caso o cache fica dentro dela.
 */
export function lerArgumentos(argv, options = {}) {
  let lido;
  try {
    lido = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { pasta: { type: 'string' }, ...options },
    });
  } catch (erro) {
    throw new ErroDeUso(erro.message);
  }
  const pais = (lido.positionals[0] ?? '').toUpperCase();
  if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(pais) || lido.positionals.length > 1) {
    throw new ErroDeUso('Informe o código do país. Exemplo: pnpm coleta:conferir ME');
  }
  const pasta = lido.values.pasta
    ? path.resolve(lido.values.pasta)
    : path.join(ROOT, 'data/coleta', pais);
  const cache = lido.values.pasta
    ? path.join(pasta, 'cache')
    : path.join(ROOT, 'cache/coleta', pais);
  return { pais, pasta, cache, opcoes: lido.values };
}

export function lerJson(arquivo) {
  let texto;
  try {
    texto = fs.readFileSync(arquivo, 'utf8');
  } catch {
    throw new ErroDeUso(`Arquivo não encontrado: ${path.relative(ROOT, arquivo)}`);
  }
  try {
    return JSON.parse(texto);
  } catch (erro) {
    throw new ErroDeUso(`${path.relative(ROOT, arquivo)} não é um JSON válido: ${erro.message}`);
  }
}

export const juntarNumeros = (texto) =>
  texto.replace(
    /\[\s+(-?[\d.]+(?:,\s+-?[\d.]+)*)\s+\]/g,
    (_, numeros) => `[${numeros.replace(/\s+/g, ' ')}]`,
  );

/** Como `gravarJson`, com um lugar por linha: arquivo menor, e um `grep` pelo slug traz o lugar todo. */
export function gravarLista(arquivo, { lugares, ...resto }) {
  const linhas = lugares.map((l) => `    ${JSON.stringify(l)}`).join(',\n');
  const inicio = JSON.stringify(resto, null, 2).replace(/\n\}$/, ',');
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(`${arquivo}.novo`, `${inicio}\n  "lugares": [\n${linhas}\n  ]\n}\n`, 'utf8');
  fs.renameSync(`${arquivo}.novo`, arquivo);
}

/** Grava por inteiro ou nada. Listas de números ficam numa linha só, para o arquivo ser legível. */
export function gravarJson(arquivo, dados) {
  const texto = juntarNumeros(JSON.stringify(dados, null, 2));
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(`${arquivo}.novo`, `${texto}\n`, 'utf8');
  fs.renameSync(`${arquivo}.novo`, arquivo);
}

/** Os lugares do guia que já existe em `data/countries/<CC>`, sem repetir `slug`. */
export function lugaresDoGuia(pais) {
  const pasta = path.join(ROOT, 'data/countries', pais);
  const regioes = path.join(pasta, 'regions');
  const arquivos = [
    path.join(pasta, 'full.json'),
    ...(fs.existsSync(regioes)
      ? fs.readdirSync(regioes).map((nome) => path.join(regioes, nome))
      : []),
  ].filter((arquivo) => arquivo.endsWith('.json') && fs.existsSync(arquivo));
  const porSlug = new Map(
    arquivos.flatMap((arquivo) => (lerJson(arquivo).places ?? []).map((l) => [l.slug, l])),
  );
  return [...porSlug.values()];
}

/** A lista escolhida; antes de ela existir, a que `coleta:descobrir` montou. */
export function lerLista({ pais, pasta }) {
  const nomes = ['candidatos.json', 'descobertos.json'].filter((n) =>
    fs.existsSync(path.join(pasta, n)),
  );
  // candidatos.json só com "area" (ou vazio) não esconde a lista descoberta
  const nome = nomes.find((n) => lerJson(path.join(pasta, n)).lugares?.length > 0) ?? nomes[0];
  return lerCandidatos({ pais, pasta, nome });
}

export function lerCandidatos({ pais, pasta, nome = 'candidatos.json' }) {
  const arquivo = path.join(pasta, nome);
  const dados = lerJson(arquivo);
  if (dados.pais !== pais) {
    throw new ErroDeUso(`${nome} é do país "${dados.pais}", não "${pais}"`);
  }
  if (!Array.isArray(dados.lugares)) throw new ErroDeUso(`${nome} está sem "lugares"`);
  const vistos = new Set();
  for (const lugar of dados.lugares) {
    // O slug vira nome de pasta: nada de barra nem de ".."
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(lugar.slug ?? '')) {
      throw new ErroDeUso(`${nome}: slug inválido "${lugar.slug}"`);
    }
    if (vistos.has(lugar.slug)) {
      throw new ErroDeUso(`${nome}: slug repetido "${lugar.slug}"`);
    }
    vistos.add(lugar.slug);
  }
  return { arquivo, dados };
}

/** Data de hoje no fuso da máquina, `AAAA-MM-DD`. */
export function hojeLocal(agora = new Date()) {
  const dois = (n) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;
}

const SEM_DECOMPOSICAO = { đ: 'd', ð: 'd', ł: 'l', ø: 'o', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe' };

/** Minúsculas e sem acento: "Đurđevića" → "durdevica". */
export function semAcento(texto) {
  return texto
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[đðłøıßæœ]/g, (letra) => SEM_DECOMPOSICAO[letra]);
}

const CIRILICO = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'd',
  е: 'e',
  ж: 'z',
  з: 'z',
  и: 'i',
  ј: 'j',
  й: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'c',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'c',
  џ: 'dz',
  ш: 's',
};

/** Como `semAcento`, com o alfabeto cirílico do sérvio passado para o latino. */
export function latinizar(texto) {
  // Antes de tirar os acentos: sem eles, "й" viraria "и"
  return semAcento(texto.toLowerCase().replace(/[а-џ]/g, (letra) => CIRILICO[letra] ?? letra));
}

export function distanciaM(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

export const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Mensagem de um erro de rede com todas as causas: o motivo verdadeiro costuma vir no fundo. */
export function detalharErro(erro) {
  const partes = [];
  for (let atual = erro; atual && partes.length < 10; atual = atual.cause) {
    partes.push(atual.message, atual.code);
  }
  return [...new Set(partes.filter(Boolean))].join(' ');
}

/** O proxy deste ambiente recusou o endereço (não foi o site). */
export const redeBloqueou = (detalhe) =>
  /Proxy response \((?:403|407)\)|ERR_TUNNEL_CONNECTION_FAILED/.test(detalhe);

/** Arquivo da página baixada: cabeçalho nosso, linha de separação e o texto da página. */
const SEPARADOR = '-----';

export function montarCopia({ url, data, final, texto }) {
  const cabecalho = [`Endereço: ${url}`, `Data: ${data}`];
  if (final && final !== url) cabecalho.push(`Levou a: ${final}`);
  return `${cabecalho.join('\n')}\n${SEPARADOR}\n${texto}\n`;
}

/** Cópias guardadas de um lugar. O cabeçalho sai do texto, para não valer como prova. */
export function lerCopias(cache, slug) {
  const pasta = path.join(cache, slug);
  if (!fs.existsSync(pasta)) return [];
  return fs
    .readdirSync(pasta)
    .filter((nome) => /^\d+\.txt$/.test(nome))
    .map((nome) => {
      const conteudo = fs.readFileSync(path.join(pasta, nome), 'utf8');
      const corte = conteudo.indexOf(`\n${SEPARADOR}\n`);
      const cabecalho = conteudo.slice(0, Math.max(0, corte));
      return {
        nome,
        url: cabecalho.match(/^Endereço: (.*)$/m)?.[1] ?? null,
        data: cabecalho.match(/^Data: (.*)$/m)?.[1] ?? null,
        texto: conteudo.slice(corte + SEPARADOR.length + 2),
      };
    });
}

/** O `fetch` do Node só usa o proxy da rede quando esta variável existe desde o início. */
function reiniciarComProxy() {
  const { env } = process;
  if (env.NODE_USE_ENV_PROXY || !(env.HTTPS_PROXY || env.https_proxy)) return;
  const filho = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: 'inherit',
    env: { ...env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' },
  });
  process.exit(filho.status ?? 1);
}

/** Roda `main` só quando o arquivo é o comando chamado, e não quando um teste o importa. */
export function executar(urlDoModulo, main, { internet = false } = {}) {
  if (!process.argv[1] || fs.realpathSync(process.argv[1]) !== fileURLToPath(urlDoModulo)) return;
  if (internet) reiniciarComProxy();
  main(process.argv.slice(2)).then(
    (codigo) => {
      process.exitCode = codigo ?? 0;
    },
    (erro) => {
      console.error(erro instanceof ErroDeUso ? `Erro: ${erro.message}` : erro);
      process.exitCode = 1;
    },
  );
}
