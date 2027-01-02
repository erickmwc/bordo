/**
 * O que o OpenStreetMap tem com nome dentro de uma área, lido das cópias que a Overture Maps publica
 * (natureza, usos do solo, água, construções, prédios e povoados). Pontos soltos de lojas, estátuas e
 * outros que não têm contorno próprio não vêm nelas.
 *
 * Dados © colaboradores do OpenStreetMap, licença ODbL 1.0. Servem para conferir posições; quem copiar
 * a posição daqui para o guia deve escrever o endereço em `posicaoFonte`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { dentroDaArea } from './area.mjs';
import { ROOT, distanciaM, gravarJson, lerJson } from './comum.mjs';
import { TIPOS_COMUNS, grauDoNome, nomeComum, nomesDoLugar, palavrasDoNome } from './nomes.mjs';
import {
  arquivosDoTipo,
  lerArquivo,
  lerPedaco,
  meioDaCaixa,
  nomesDaLinha,
  versaoMaisNova,
} from './overture.mjs';

export const LICENCA_DO_OSM = 'ODbL-1.0';
/** Vai em todo arquivo que guarde opções vindas dele */
export const CREDITO_DO_OSM =
  '© colaboradores do OpenStreetMap, ODbL 1.0 (https://www.openstreetmap.org/copyright)';
const TEMAS = [
  'theme=base/type=land',
  'theme=base/type=land_use',
  'theme=base/type=water',
  'theme=base/type=infrastructure',
  'theme=buildings/type=building',
  'theme=divisions/type=division',
];
const COLUNAS = ['bbox', 'names', 'sources', 'subtype', 'class'];
const FORMATO = 1;
const AO_MESMO_TEMPO = 24;
/** O fim de cada arquivo diz a área que ele cobre */
const FIM_DO_ARQUIVO = 16_000;
/** Contorno maior que isto: o meio dele não é o ponto do lugar, então guardamos o tamanho */
const CONTORNO_GRANDE_M = 300;

async function emFila(lista, tarefa) {
  const respostas = [];
  let proximo = 0;
  await Promise.all(
    Array.from({ length: AO_MESMO_TEMPO }, async () => {
      while (proximo < lista.length) {
        const i = proximo++;
        respostas[i] = await tarefa(lista[i]);
      }
    }),
  );
  return respostas;
}

/** Área de cada arquivo da versão. Vale para qualquer país: fica no cache comum. */
async function indiceDosArquivos(versao) {
  const guardado = path.join(ROOT, 'cache/coleta/_openstreetmap-arquivos.json');
  if (fs.existsSync(guardado)) {
    const anterior = lerJson(guardado);
    if (anterior.versao === versao && anterior.formato === FORMATO) return anterior.arquivos;
  }
  const listas = await Promise.all(TEMAS.map((tema) => arquivosDoTipo(versao, tema)));
  const arquivos = await emFila(listas.flat(), async (arquivo) => {
    const inicio = Math.max(0, arquivo.tamanho - FIM_DO_ARQUIVO);
    const fim = Buffer.from(await lerPedaco(arquivo, inicio)).toString('latin1');
    const caixa = fim
      .match(/"bbox":\s*\[([^\]]+)\]/)?.[1]
      .split(',')
      .map(Number);
    // Sem a área escrita, o arquivo é sempre aberto
    return { ...arquivo, caixa: caixa?.length === 4 ? caixa : [-180, -90, 180, 90] };
  });
  gravarJson(guardado, { formato: FORMATO, versao, arquivos });
  return arquivos;
}

const LETRAS = { n: 'node', w: 'way', r: 'relation' };
/** "w12345@6" → "way/12345" */
function elemento(codigo) {
  const [, letra, numero] = /^([nwr])(\d+)/.exec(codigo ?? '') ?? [];
  return letra ? `${LETRAS[letra]}/${numero}` : null;
}

/** Registro com nome vindo do OpenStreetMap, ou `null`. */
export function resumirLinha(linha) {
  const fonte = linha.sources?.find((s) => !s.property) ?? linha.sources?.[0];
  const nomes = nomesDaLinha(linha);
  if (fonte?.dataset !== 'OpenStreetMap' || nomes.length === 0) return null;
  const { xmin, ymin, xmax, ymax } = linha.bbox;
  const tamanho = distanciaM({ lat: ymin, lng: xmin }, { lat: ymax, lng: xmax });
  const classe = [linha.class, linha.subtype].find((c) => c && c !== 'yes') ?? null;
  return {
    id: elemento(fonte.record_id),
    nomes,
    ...meioDaCaixa(linha.bbox),
    categoria: classe,
    ...(tamanho > CONTORNO_GRANDE_M
      ? { caixa: [ymin, xmin, ymax, xmax].map((v) => Number(v.toFixed(5))) }
      : {}),
  };
}

/** Guarda o recorte no cache: rodar o comando de novo não baixa a base outra vez. */
export async function registrosDoOpenStreetMap(area, cache) {
  const versao = await versaoMaisNova();
  const guardado = path.join(cache, '_openstreetmap.json');
  if (fs.existsSync(guardado)) {
    const anterior = lerJson(guardado);
    if (
      anterior.formato === FORMATO &&
      anterior.versao === versao &&
      JSON.stringify(anterior.area) === JSON.stringify(area)
    ) {
      return anterior;
    }
  }
  const arquivos = (await indiceDosArquivos(versao)).filter(
    ({ caixa: [oeste, sul, leste, norte] }) =>
      oeste <= area.east && leste >= area.west && sul <= area.north && norte >= area.south,
  );
  const tratar = (linhas) => linhas.map(resumirLinha).filter((r) => r && dentroDaArea(r, area));
  const achados = await emFila(arquivos, (a) => lerArquivo(a, area, COLUNAS, tratar));
  // O mesmo elemento pode vir em dois temas (castelo: prédio e uso do solo)
  const registros = [...new Map(achados.flat().map((r) => [r.id ?? r, r])).values()];
  const recorte = { formato: FORMATO, versao, licenca: LICENCA_DO_OSM, area, registros };
  gravarJson(guardado, recorte);
  return recorte;
}

/** Só levam o nome de um lugar vizinho, ou são área administrativa: o meio dela não é a vila. */
const NAO_E_O_LUGAR = new Set(
  (
    'bus_stop stop_position platform tree tree_row plant_nursery information parking atm ' +
    'country dependency macroregion region macrocounty county localadmin archipelago'
  ).split(' '),
);
const MAXIMO_POR_LUGAR = 8;

const palavrasProprias = (nome) => {
  const todas = [...palavrasDoNome(nomeComum(nome))];
  const proprias = todas.filter((p) => !TIPOS_COMUNS.has(p));
  return proprias.length > 0 ? proprias : todas;
};

/**
 * Registros com o nome de cada lugar, já no formato de `opcoesDePosicao`: os mais próximos quando o
 * lugar tem posição. Devolve um `Map` de slug para lista.
 */
export function opcoesDoOpenStreetMap(lugares, registros, { pais, raioKm = Infinity }) {
  const porPalavra = new Map();
  for (const registro of registros) {
    if (NAO_E_O_LUGAR.has(registro.categoria)) continue;
    for (const palavra of new Set(registro.nomes.flatMap(palavrasProprias))) {
      if (!porPalavra.has(palavra)) porPalavra.set(palavra, []);
      porPalavra.get(palavra).push(registro);
    }
  }
  const ORDEM = ['igual', 'equivalente'];
  return new Map(
    lugares.map((lugar) => {
      const palavras = new Set(nomesDoLugar(lugar).flatMap(palavrasProprias));
      const temPosicao = Number.isFinite(lugar.lat);
      const graus = temPosicao ? raioKm / 111 : Infinity;
      const grausLng = graus / Math.cos(((lugar.lat ?? 0) * Math.PI) / 180);
      // Palavra comum ("kościół") está em milhares de registros: a posição corta antes do nome
      const possiveis = new Set();
      for (const palavra of palavras) {
        for (const r of porPalavra.get(palavra) ?? []) {
          if (graus === Infinity) possiveis.add(r);
          else if (
            Math.abs(r.lat - lugar.lat) <= graus &&
            Math.abs(r.lng - lugar.lng) <= grausLng
          ) {
            possiveis.add(r);
          }
        }
      }
      const opcoes = [...possiveis]
        .flatMap(({ nomes, ...registro }) => {
          const [melhor] = nomes
            .map((nome) => ({
              nome,
              grau: grauDoNome(lugar, { ...registro, origem: 'openstreetmap', nome }, { pais }),
            }))
            .filter((n) => n.grau)
            .sort((a, b) => ORDEM.indexOf(a.grau) - ORDEM.indexOf(b.grau));
          if (!melhor) return [];
          return [
            {
              origem: 'openstreetmap',
              nome: melhor.nome,
              lat: registro.lat,
              lng: registro.lng,
              semelhanca: melhor.grau === 'igual' ? 1 : 0.9,
              nomeIgual: melhor.grau === 'igual',
              categoria: registro.categoria,
              id: registro.id,
              ...(registro.caixa ? { caixa: registro.caixa } : {}),
            },
          ];
        })
        .sort((a, b) =>
          temPosicao ? distanciaM(lugar, a) - distanciaM(lugar, b) : b.semelhanca - a.semelhanca,
        );
      return [lugar.slug, opcoes.slice(0, MAXIMO_POR_LUGAR)];
    }),
  );
}
