/**
 * Segunda busca para os lugares que ficaram sem foto: procura no Commons com pistas escritas à mão
 * (categorias e termos em outros idiomas) em data/coleta/<CC>/fotos-pistas.json e monta as folhas.
 * Não escolhe nem publica: quem revisa olha as folhas. Resultado em data/coleta/<CC>/fotos/segunda/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { citesPlace, readFile } from '../../servidor/tarefas/candidatas.mjs';
import { SearchBusy, createWikimedia } from '../../servidor/tarefas/wikimedia.mjs';
import { ROOT, distanciaM, gravarJson, lerJson } from './comum.mjs';
import { nomeDoArquivo } from './escolher-fotos.mjs';
import { lerLugares } from './fotos.mjs';
import { folha } from './navegador.mjs';

const POR_LUGAR = 8;
const LUGARES_POR_FOLHA = 7;
/** Menos candidatas que isto: uma nova rodada procura de novo */
const POUCAS = 3;
const PROPS = {
  prop: 'imageinfo|coordinates',
  iiprop: 'url|extmetadata|size|mime',
  iiurlwidth: '960',
  iiextmetadatafilter: 'Artist|Credit|LicenseShortName|UsageTerms|ImageDescription|Assessments',
  colimit: 'max',
};

/** Junta o que vier das categorias, das buscas e dos arredores de um lugar. */
async function procurar(wiki, lugar, pista) {
  const achados = [];
  const tentar = async (de, params) => {
    // A busca da Wikimedia avisa quando está ocupada: espera e tenta de novo, até quatro vezes
    for (let vez = 1; vez <= 4; vez++) {
      try {
        // Uma página de resultados basta; seguir as continuações multiplicaria as consultas
        const body = await wiki.ask('commons.wikimedia.org', { action: 'query', ...params, ...PROPS });
        const pages = [...(body.query?.pages ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
        for (const page of pages) achados.push({ page, de });
        return;
      } catch (err) {
        if (!(err instanceof SearchBusy) || vez === 4) {
          console.log(`${lugar.slug} (${de}): ${err.message}`);
          return;
        }
        await sleep(20_000 * vez);
      }
    }
  };
  const busca = (termo) => ({
    generator: 'search',
    gsrnamespace: '6',
    gsrlimit: '30',
    gsrsearch: termo,
  });
  for (const nome of pista.cat ?? []) await tentar('categoria', busca(`deepcat:"${nome}" filetype:bitmap`));
  for (const termo of pista.q ?? []) await tentar('busca', busca(`${termo} filetype:bitmap`));
  if (pista.perto) {
    await tentar('perto', {
      generator: 'geosearch',
      ggscoord: `${lugar.lat}|${lugar.lng}`,
      ggsnamespace: '6',
      ggsradius: String(pista.perto),
      ggslimit: '40',
    });
  }
  return achados;
}

/** Categoria primeiro, depois o que cita o lugar; intercala as fontes para dar variedade. */
function ordenar(lugar, pista, achados, usadas) {
  const vistos = new Set();
  const filas = { categoria: [], busca: [], perto: [] };
  for (const { page, de } of achados) {
    const file = readFile(page);
    if (!file || vistos.has(file.name) || usadas.has(nomeDoArquivo(file.photoUrl))) continue;
    vistos.add(file.name);
    const km = file.position ? distanciaM(lugar, file.position) / 1000 : null;
    if (km !== null && km > (pista.km ?? 3)) continue;
    const nomes = [lugar.localName, ...(lugar.outrosNomes ?? []), lugar.name].filter(Boolean);
    const cita = citesPlace({ names: nomes, city: lugar.city ?? lugar.baseCity ?? '' }, `${file.name} ${file.description}`);
    const nota = (cita ? 3 : 0) + (file.awarded ? 3 : 0) + (file.ratio >= 1.2 && file.ratio <= 1.9 ? 2 : 0);
    filas[de].push({ ...file, de, cita, km, nota });
  }
  for (const fila of Object.values(filas)) fila.sort((a, b) => b.nota - a.nota);
  const saida = [];
  const series = new Map();
  for (let i = 0; saida.length < POR_LUGAR && i < 200; i++) {
    for (const fila of Object.values(filas)) {
      const c = fila[i];
      if (!c || saida.length >= POR_LUGAR) continue;
      // Até duas fotos do mesmo autor em série, para não encher a folha com o mesmo ângulo
      const serie = `${c.author} ${c.name.replace(/\.\w+$/, '').replace(/[\d\W_]+/g, '')}`;
      if ((series.get(serie) ?? 0) >= 2) continue;
      series.set(serie, (series.get(serie) ?? 0) + 1);
      saida.push(c);
    }
  }
  return saida;
}

export async function segundaBusca(pais, { registro, baixar, miniatura }) {
  const pistas = lerJson(path.join(ROOT, 'data/coleta', pais, 'fotos-pistas.json'));
  const pasta = path.join(ROOT, 'data/coleta', pais, 'fotos', 'segunda');
  fs.mkdirSync(pasta, { recursive: true });
  const arquivoCandidatas = path.join(pasta, 'candidatas.json');
  const lugares = fs.existsSync(arquivoCandidatas) ? lerJson(arquivoCandidatas).lugares : {};
  const rodada = fs.readdirSync(pasta).some((f) => f.startsWith('linhas-1-')) ? 2 : 1;
  const usadas = new Set(
    Object.values(registro.places)
      .filter((f) => f?.photoUrl)
      .map((f) => nomeDoArquivo(f.photoUrl)),
  );
  const fichas = lerLugares(pais).filter(
    (l) =>
      pistas[l.slug] &&
      !registro.places[l.slug]?.photoUrl &&
      (lugares[l.slug]?.candidatas.length ?? 0) < POUCAS,
  );
  const wiki = createWikimedia();
  const novos = [];
  for (const lugar of fichas) {
    const pista = pistas[lugar.slug];
    const achados = await procurar(wiki, lugar, pista);
    const antes = lugares[lugar.slug]?.candidatas.length ?? 0;
    const depois = {
      candidatas: ordenar(lugar, pista, achados, usadas).map((c) => ({
        photoUrl: c.photoUrl,
        previewUrl: c.previewUrl,
        photoAuthor: c.author,
        photoLicense: c.license,
        source: c.source,
        descricao: c.description,
        origem: c.de,
        citaOLugar: c.cita,
        distanciaKm: c.km === null ? null : Number(c.km.toFixed(2)),
      })),
    };
    console.log(`${lugar.slug}: ${achados.length} arquivos, ${depois.candidatas.length} candidatas`);
    if (!lugares[lugar.slug] || depois.candidatas.length > antes) {
      lugares[lugar.slug] = depois;
      novos.push(lugar.slug);
    }
    gravarJson(arquivoCandidatas, { lugares });
  }

  const linhas = novos.map((slug) => [slug, lugares[slug]]).filter(([, l]) => l.candidatas.length > 0);
  for (let n = 0; n * LUGARES_POR_FOLHA < linhas.length; n++) {
    const quadros = [];
    for (const [i, [slug, { candidatas }]] of linhas
      .slice(n * LUGARES_POR_FOLHA, (n + 1) * LUGARES_POR_FOLHA)
      .entries()) {
      const linha = n * LUGARES_POR_FOLHA + i + 1;
      quadros.push({ legenda: `L${linha} ${slug}`, arquivo: null });
      for (let k = 0; k < POR_LUGAR; k++) {
        const c = candidatas[k];
        const arquivo = c ? miniatura(pais, c.previewUrl) : null;
        const ok = c ? await baixar(c.previewUrl, arquivo) : false;
        quadros.push({
          legenda: c ? `L${linha}.${k + 1}${ok ? '' : ' (não baixou)'}` : '',
          arquivo: ok ? arquivo : null,
        });
      }
    }
    folha(quadros, path.join(pasta, `linhas-${rodada}-${String(n + 1).padStart(2, '0')}.jpg`), {
      colunas: POR_LUGAR + 1,
      largura: 200,
      altura: 134,
    });
  }
  gravarJson(path.join(pasta, `indice-${rodada}.json`), {
    linhas: linhas.map(([slug]) => slug),
    nada: Object.entries(lugares)
      .filter(([, l]) => l.candidatas.length === 0)
      .map(([slug]) => slug),
  });
}
