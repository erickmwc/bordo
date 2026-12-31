/**
 * Lugares da Overture Maps dentro de uma área, lidos direto dos arquivos públicos. Cada arquivo tem
 * perto de 1 GB: lemos só o índice e os blocos que tocam a área (alguns MB por país).
 */
import fs from 'node:fs';
import path from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import { dentroDaArea } from './area.mjs';
import { detalharErro, gravarJson, lerJson, pausa, redeBloqueou } from './comum.mjs';

export const ORIGEM = 'https://overturemaps-us-west-2.s3.amazonaws.com';
const COLUNAS = [
  'id',
  'bbox',
  'names',
  'websites',
  'addresses',
  'sources',
  'basic_category',
  'operating_status',
  'confidence',
  'taxonomy',
];
/** Muda quando o recorte ganha campos: o cache antigo deixa de valer */
const FORMATO = 2;

export async function pedir(url, headers = {}) {
  let motivo;
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    if (tentativa > 0) await pausa(2000 * tentativa);
    try {
      const resposta = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
      if (resposta.ok) return Buffer.from(await resposta.arrayBuffer());
      motivo = `erro ${resposta.status}`;
    } catch (erro) {
      motivo = detalharErro(erro);
      if (redeBloqueou(motivo)) break;
    }
  }
  throw new Error(`a base da Overture não respondeu (${motivo})`);
}

async function listar(consulta) {
  return (await pedir(`${ORIGEM}/?list-type=2&${consulta}`)).toString('utf8');
}

export async function versaoMaisNova() {
  const xml = await listar('prefix=release/&delimiter=/');
  const versoes = [...xml.matchAll(/<Prefix>release\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/g)];
  const mais = versoes
    .map((m) => m[1])
    .sort()
    .at(-1);
  if (!mais) throw new Error('a lista de versões da Overture veio vazia');
  return mais;
}

function blocoTocaArea(bloco, area) {
  const limites = (campo) => {
    const coluna = bloco.columns.find(
      (c) => c.meta_data.path_in_schema.join('.') === `bbox.${campo}`,
    );
    return coluna?.meta_data.statistics ?? {};
  };
  // Sem estatística, a comparação dá falso e o bloco é lido
  return !(
    limites('xmin').min_value > area.east ||
    limites('xmax').max_value < area.west ||
    limites('ymin').min_value > area.north ||
    limites('ymax').max_value < area.south
  );
}

export const nomesDaLinha = ({ names }) => [
  ...new Set(
    [
      names?.primary,
      ...Object.values(names?.common ?? {}),
      ...(names?.rules ?? []).map((r) => r.value),
    ].filter(Boolean),
  ),
];

export const meioDaCaixa = ({ xmin, ymin, xmax, ymax }) => ({
  lat: Number(((ymin + ymax) / 2).toFixed(6)),
  lng: Number(((xmin + xmax) / 2).toFixed(6)),
});

function resumir(linha) {
  const endereco = linha.addresses?.[0];
  // A primeira fonte sem "property" é de onde vieram o nome e a posição
  const fonte = linha.sources?.find((s) => !s.property) ?? linha.sources?.[0];
  return {
    id: linha.id,
    nomes: nomesDaLinha(linha),
    ...meioDaCaixa(linha.bbox),
    fonte: String(fonte?.dataset ?? 'desconhecida').toLowerCase(),
    sites: linha.websites ?? [],
    localidade: endereco?.locality ?? null,
    pais: endereco?.country ?? null,
    categoria: linha.basic_category ?? null,
    situacao: linha.operating_status ?? null,
    confianca: Number.isFinite(linha.confidence) ? Number(linha.confidence.toFixed(2)) : null,
    ramos: linha.taxonomy?.hierarchy ?? [],
    licenca: fonte?.license ?? null,
  };
}

export async function lerPedaco({ chave, tamanho }, inicio, fim = tamanho) {
  const bytes = await pedir(`${ORIGEM}/${chave}`, { Range: `bytes=${inicio}-${fim - 1}` });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** O índice de cada arquivo serve para todas as áreas do mesmo pedido */
const indices = new Map();

/** Lê as `colunas` dos blocos que tocam a área e passa cada bloco de linhas por `tratar`. */
export async function lerArquivo(arquivo, area, colunas, tratar) {
  const file = {
    byteLength: arquivo.tamanho,
    slice: (inicio, fim) => lerPedaco(arquivo, inicio, fim),
  };
  if (!indices.has(arquivo.chave)) indices.set(arquivo.chave, parquetMetadataAsync(file));
  const metadata = await indices.get(arquivo.chave);
  const achados = [];
  let rowStart = 0;
  for (const bloco of metadata.row_groups) {
    const rowEnd = rowStart + Number(bloco.num_rows);
    if (blocoTocaArea(bloco, area)) {
      const linhas = await parquetReadObjects({
        file,
        metadata,
        rowStart,
        rowEnd,
        columns: colunas,
        compressors: { ZSTD: (bytes) => zstdDecompressSync(bytes) },
      });
      achados.push(...tratar(linhas));
    }
    rowStart = rowEnd;
  }
  return achados;
}

/** Arquivos de um tipo de dado (`theme=places/type=place`), com o tamanho de cada um. */
export async function arquivosDoTipo(versao, tipo) {
  const xml = await listar(`prefix=release/${versao}/${tipo}/`);
  const arquivos = [...xml.matchAll(/<Key>([^<]+\.parquet)<\/Key>.*?<Size>(\d+)<\/Size>/gs)].map(
    ([, chave, tamanho]) => ({ chave, tamanho: Number(tamanho) }),
  );
  if (arquivos.length === 0) throw new Error(`a versão ${versao} da Overture está sem ${tipo}`);
  return arquivos;
}

/** Guarda o recorte no cache: rodar o comando de novo não baixa a base outra vez. */
export async function lugaresDaOverture(area, cache) {
  const versao = await versaoMaisNova();
  const guardado = path.join(cache, '_overture.json');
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
  const arquivos = await arquivosDoTipo(versao, 'theme=places/type=place');
  const tratar = (linhas) => linhas.map(resumir).filter((l) => dentroDaArea(l, area));
  const lugares = (
    await Promise.all(arquivos.map((a) => lerArquivo(a, area, COLUNAS, tratar)))
  ).flat();
  const recorte = { formato: FORMATO, versao, area, lugares };
  gravarJson(guardado, recorte);
  return recorte;
}
