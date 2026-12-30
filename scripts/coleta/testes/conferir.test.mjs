import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CAMPOS, ROOT, hojeLocal, montarCopia } from '../comum.mjs';
import { numerosAusentes } from '../numeros.mjs';
import { conferir, problemaDaData, problemaDoHorario } from '../porteiro.mjs';

const HOJE = '2026-12-28';
const URL_OFICIAL = 'https://museu.exemplo/visita';
const PAGINA = `Muzej Primjer
Radno vrijeme: utorak – nedjelja
09:00 – 17:00. Ponedjeljkom zatvoreno.
Ulaznica za odrasle: 5,00 € po osobi`;

const HORARIO_BOM = {
  estado: 'encontrado',
  valor: 'Terça a domingo, 9h às 17h; fechado às segundas',
  trecho: 'utorak – nedjelja 09:00 – 17:00. Ponedjeljkom zatvoreno.',
  url: URL_OFICIAL,
  consultadoEm: HOJE,
};
const VAZIO = { estado: 'nao_encontrado' };
const camposVazios = () => Object.fromEntries(CAMPOS.map((c) => [c, { ...VAZIO }]));
const lugar = (campos = {}, slug = 'museu') => ({
  slug,
  campos: { ...camposVazios(), ...campos },
  observacoes: [],
});

/** Confere lugares inventados e devolve os motivos das reprovações. */
function motivos(lugares, { copias = [{ url: URL_OFICIAL, texto: PAGINA }], arquivos } = {}) {
  const { reprovacoes } = conferir({
    pais: 'ME',
    candidatos: [
      { slug: 'museu', paginas: [{ url: URL_OFICIAL, tipo: 'oficial' }] },
      { slug: 'igreja', paginas: [] },
    ],
    arquivos: arquivos ?? [{ nome: 'a.json', dados: { pais: 'ME', lugares } }],
    copiasDe: () => copias,
    hoje: HOJE,
  });
  return reprovacoes.map((r) => r.motivo);
}
const comHorario = (mudanca) => motivos([lugar({ horario: { ...HORARIO_BOM, ...mudanca } })]);

test('lugar correto passa, com os totais certos', () => {
  const { reprovacoes, totais } = conferir({
    pais: 'ME',
    candidatos: [{ slug: 'museu', paginas: [{ url: URL_OFICIAL }] }],
    arquivos: [
      { nome: 'a.json', dados: { pais: 'ME', lugares: [lugar({ horario: HORARIO_BOM })] } },
    ],
    copiasDe: () => [{ url: URL_OFICIAL, texto: PAGINA }],
    hoje: HOJE,
  });
  assert.deepEqual(reprovacoes, []);
  assert.deepEqual(totais, { lugares: 1, encontrados: 1, vazios: 5, reprovados: 0 });
});

test('trecho: ignora maiúsculas, acentos, espaços e quebras; reprova o que não está na página', () => {
  assert.deepEqual(
    comHorario({ trecho: 'UTORAK –  nedjelja\n09:00 – 17:00.\u00a0Ponedjeljkom zatvóreno' }),
    [],
  );
  assert.match(comHorario({ trecho: 'svakog dana od 09:00 do 17:00' })[0], /não existe na página/);
});

test('trecho: 15 caracteres passam, 14 não', () => {
  const endereco = (trecho) =>
    motivos([lugar({ endereco: { ...HORARIO_BOM, valor: 'Muzej', trecho } })]);
  assert.deepEqual(endereco('Muzej Primjer R'), []);
  assert.match(endereco('Muzej Primjer ')[0], /menos de 15/);
});

test('trecho: página que não foi baixada reprova', () => {
  const resultado = motivos([lugar({ horario: HORARIO_BOM })], { copias: [] });
  assert.match(resultado[0], /não foi baixada/);
});

test('número do valor precisa estar no trecho', () => {
  assert.deepEqual(comHorario({}), []);
  assert.match(
    comHorario({ valor: 'Terça a domingo, 9h às 18h' })[0],
    /não aparece no trecho: 18h/,
  );
  // Sem número no valor, nada é exigido
  assert.deepEqual(comHorario({ valor: 'Terça a domingo' }), []);
});

test('endereço precisa estar nas páginas do candidato', () => {
  assert.match(comHorario({ url: 'https://outro.exemplo/' })[0], /não está nas páginas/);
});

test('horário precisa ser entendido pelo app', () => {
  for (const bom of [
    'Todos os dias, 9h às 17h',
    'Terça a domingo, 9h às 17h; fechado às segundas',
    'Abril a outubro, todos os dias, 8h às 20h; novembro a março, fechado',
    'Abril a outubro, terça a domingo, 9h às 17h; novembro a março, segunda a sexta, 9h às 15h',
  ]) {
    assert.equal(problemaDoHorario(bom, HOJE), null, bom);
  }
  assert.match(problemaDoHorario('Todos os dias, 9h às 17h (confirmar)', HOJE), /parênteses/);
  assert.match(problemaDoHorario('Sob consulta', HOJE), /não entende/);
  assert.match(problemaDoHorario('Daily 9 AM - 5 PM', HOJE), /não entende/);
  // O app leria só abril e outubro, sem avisar
  assert.match(
    problemaDoHorario('1 de abril a 31 de outubro, todos os dias, 8h às 20h', HOJE),
    /dia do mês/,
  );
  assert.match(problemaDoHorario('Segunda a sexta, 9h às 17h; domingo, fechado', HOJE), /domingo/);
});

test('campos: falta, sobra, estado errado e preenchimento pela metade', () => {
  const { acesso: _acesso, ...semAcesso } = camposVazios();
  assert.deepEqual(motivos([{ slug: 'museu', campos: semAcesso }]), ['campo faltando']);
  assert.match(motivos([lugar({ telefone: VAZIO })])[0], /não existe no formato/);
  assert.match(motivos([lugar({ horario: { estado: 'talvez' } })])[0], /"estado" precisa ser/);
  assert.match(comHorario({ trecho: undefined })[0], /falta preencher: trecho/);
  assert.match(motivos([lugar({ horario: { ...VAZIO, valor: '9h' } })])[0], /nao_encontrado/);
});

test('slug: desconhecido e repetido, no mesmo arquivo ou em dois', () => {
  assert.match(motivos([lugar({}, 'inventado')])[0], /desconhecido/);
  assert.match(motivos([lugar(), lugar()])[0], /repetido/);
  const arquivo = (nome) => ({ nome, dados: { pais: 'ME', lugares: [lugar()] } });
  assert.match(motivos(null, { arquivos: [arquivo('a.json'), arquivo('b.json')] })[0], /a\.json/);
  assert.deepEqual(motivos([lugar(), lugar({}, 'igreja')]), []);
});

test('data: hoje e 180 dias passam; futuro, 181 dias e data inexistente não', () => {
  assert.equal(problemaDaData(HOJE, HOJE), null);
  assert.equal(problemaDaData('2026-07-01', HOJE), null);
  assert.match(problemaDaData('2026-06-30', HOJE), /mais de 180/);
  assert.match(problemaDaData('2026-12-29', HOJE), /futuro/);
  assert.match(problemaDaData('2026-02-30', HOJE), /não é uma data/);
  assert.match(problemaDaData('28/12/2026', HOJE), /não é uma data/);
});

test('horas: formas diferentes da mesma hora são iguais', () => {
  const bate = (valor, trecho) =>
    assert.deepEqual(numerosAusentes('horario', valor, trecho), [], trecho);
  for (const trecho of [
    'open 8h',
    'open 08:00',
    'open 8 AM',
    'open 8 a.m.',
    'open 8.00',
    'od 8 do 20',
    'od 8 sati',
    'open 08⁰⁰–20⁰⁰',
    '0800-2000',
    '8–20h',
    '8,00 – 20,00 h',
    'od 08,00 do 20,00h',
    '8:00h-20:00h',
  ]) {
    bate('Todos os dias, 8h', trecho);
  }
  bate('8h às 20h', '8 AM – 8 PM');
  bate('8h30 às 16h30', '8:30–16:30');
  bate('13h às 17h', 'daily 1–5 PM');
  bate('12h às 0h', 'from noon to midnight');
  bate('24 horas', 'open 24/7');
  bate('Abril a outubro, 9h às 17h', '01.04.2026 - 31.10.2026: 09:00-17:00');
});

test('horas: hora diferente, preço e data não servem de prova', () => {
  const falta = (valor, trecho, esperado) =>
    assert.deepEqual(numerosAusentes('horario', valor, trecho), esperado, trecho);
  falta('8h', 'open 8:30', ['8h']);
  falta('8h', 'open 8 PM', ['8h']);
  falta('8h', 'ulaznica 8 €', ['8h']);
  falta('8h', 'ulaznica 8,00 EUR', ['8h']);
  falta('Todos os dias, 8h às 21h', 'od 08,00 do 20,00h', ['21h']);
  falta('15h', 'objavljeno 15.05.2026.', ['15h']);
  falta('20h', 'open 8 AM', ['20h']);
});

test('preço: formas diferentes do mesmo valor são iguais; hora e porcentagem não servem', () => {
  const ausentes = (valor, trecho) => numerosAusentes('precoAdulto', valor, trecho);
  for (const trecho of ['€ 5', '5,00', '5 EUR', '5.00€', 'Adults 5', '5,- eura']) {
    assert.deepEqual(ausentes('5', trecho), [], trecho);
  }
  assert.deepEqual(ausentes(5, 'Adults €5'), []);
  assert.deepEqual(ausentes('5-8', 'od 5 do 8 eura'), []);
  assert.deepEqual(ausentes('2,50', 'Ticket 2.5 €'), []);
  assert.deepEqual(ausentes('0', 'Ulaz je slobodan'), []);
  assert.deepEqual(ausentes('0', 'Admission is free'), []);
  assert.deepEqual(ausentes('0', 'Free WiFi, tickets sold here'), ['0']);
  assert.deepEqual(ausentes('5', 'Tickets €15'), ['5']);
  assert.deepEqual(ausentes('5', 'Tickets €5.50'), ['5']);
  assert.deepEqual(ausentes('5', 'open until 5 PM'), ['5']);
  assert.deepEqual(ausentes('5', 'popust 5%'), ['5']);
  assert.deepEqual(ausentes('5-8', 'Tickets €5'), ['8']);
});

test('outros campos: milhar e número de rua', () => {
  assert.deepEqual(numerosAusentes('acesso', 'Subida de 1350 degraus', 'climb 1,350 steps'), []);
  assert.deepEqual(numerosAusentes('acesso', 'Subida de 1350 degraus', 'climb 1.300 steps'), [
    '1350',
  ]);
  assert.deepEqual(
    numerosAusentes('endereco', 'Trg 5a, 85330 Kotor', 'Trg br.5a, 85 330 Kotor'),
    [],
  );
});

/** Motivos de reprovação de um item de `editorial` do lugar "museu". */
const PAGINA_DE_HISTORIA = `The fort was built in 1587 by King Philip, and rebuilt in the 19th century.
It has seven cannons and a view over the valley. About 20,000 people visit it every May.`;
function doEditorial(editorial) {
  const { reprovacoes, editorial: totais } = conferir({
    pais: 'ME',
    candidatos: [
      { slug: 'museu', paginas: [{ url: URL_OFICIAL }] },
      { slug: 'igreja', paginas: [] },
    ],
    arquivos: [{ nome: 'a.json', dados: { pais: 'ME', lugares: [{ ...lugar(), editorial }] } }],
    copiasDe: () => [{ url: URL_OFICIAL, texto: PAGINA_DE_HISTORIA }],
    hoje: HOJE,
  });
  assert.equal(totais.itens, Object.keys(editorial).length);
  assert.equal(totais.reprovados > 0, reprovacoes.length > 0);
  return reprovacoes.map((r) => `${r.campo}: ${r.motivo}`);
}
const historia = (texto, trecho) => doEditorial({ historia: { texto, trecho, url: URL_OFICIAL } });
const CONSTRUIDO = 'The fort was built in 1587 by King Philip, and rebuilt in the 19th century.';

test('editorial: o trecho precisa existir na página baixada deste lugar', () => {
  assert.deepEqual(historia('Erguido em 1587 e refeito no século XIX.', CONSTRUIDO), []);
  assert.match(
    historia('Um forte antigo.', 'The fort was built by the Romans.')[0],
    /^editorial\.historia: o trecho não existe na página baixada/,
  );
  const deOutra = { texto: 'Um forte.', trecho: CONSTRUIDO, url: 'https://outra.exemplo/' };
  assert.match(doEditorial({ historia: deOutra })[0], /não está nas páginas deste lugar/);
  assert.match(
    doEditorial({ historia: { texto: 'Um forte.' } })[0],
    /falta preencher: trecho, url/,
  );
});

test('editorial: número, ano, século, mês e número por extenso precisam estar no trecho', () => {
  assert.match(historia('Erguido em 1578.', CONSTRUIDO)[0], /não aparece no trecho: 1578/);
  assert.match(historia('Refeito no século XVIII.', CONSTRUIDO)[0], /século XVIII/);
  // O ano de 1587 prova o século XVI
  assert.deepEqual(historia('Forte do século XVI.', CONSTRUIDO), []);

  const numeros =
    'It has seven cannons and a view over the valley. About 20,000 people visit it every May.';
  assert.deepEqual(historia('Tem 7 canhões e recebe 20 mil pessoas em maio.', numeros), []);
  assert.deepEqual(historia('Tem sete canhões.', numeros), []);
  assert.match(historia('Tem oito canhões.', numeros)[0], /oito/);
  assert.match(historia('Recebe 30 mil pessoas.', numeros)[0], /30000/);
  assert.match(historia('A festa é em junho.', numeros)[0], /junho/);
  // Aqui "Maio" é a ilha, e não o mês
  assert.deepEqual(historia('O forte da ilha do Maio.', CONSTRUIDO), []);
});

test('editorial: lista, "para quem", "combina com" e item desconhecido', () => {
  const bom = {
    texto: 'Sete canhões.',
    trecho: 'It has seven cannons and a view',
    url: URL_OFICIAL,
  };
  assert.deepEqual(
    doEditorial({
      oQueSeVe: [bom, bom],
      paraQuem: 'Quem gosta de história e vista.',
      combinaCom: ['igreja'],
    }),
    [],
  );
  assert.match(
    doEditorial({ oQueSeVe: [bom, { ...bom, texto: 'Nove canhões.' }] })[0],
    /^editorial\.oQueSeVe: 2º: .*nove/,
  );
  assert.match(doEditorial({ oQueSeVe: [] })[0], /lista vazia/);
  assert.match(doEditorial({ paraQuem: 'Quem tem 2 horas.' })[0], /sem trecho que prove: 2/);
  assert.match(doEditorial({ combinaCom: ['farol'] })[0], /slug desconhecido: farol/);
  assert.match(doEditorial({ dica: bom })[0], /não existe no formato/);
});

test('comando: mostra lugar, campo e motivo, e sai com erro só quando reprova', (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'coleta-'));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const gravar = (nome, conteudo) => {
    fs.mkdirSync(path.dirname(path.join(pasta, nome)), { recursive: true });
    fs.writeFileSync(path.join(pasta, nome), conteudo);
  };
  const rodar = (...args) =>
    spawnSync(
      'node',
      [path.join(ROOT, 'scripts/coleta/conferir.mjs'), 'ME', '--pasta', pasta, ...args],
      {
        encoding: 'utf8',
      },
    );
  const hoje = hojeLocal();
  const fatos = (valor) =>
    JSON.stringify({
      pais: 'ME',
      lugares: [lugar({ horario: { ...HORARIO_BOM, valor, consultadoEm: hoje } })],
    });
  gravar(
    'candidatos.json',
    JSON.stringify({ pais: 'ME', lugares: [{ slug: 'museu', paginas: [{ url: URL_OFICIAL }] }] }),
  );
  gravar('cache/museu/1.txt', montarCopia({ url: URL_OFICIAL, data: hoje, texto: PAGINA }));
  gravar('fatos/baia.json', fatos(HORARIO_BOM.valor));
  gravar('outro.json', fatos('Todos os dias, 7h às 17h'));

  const bom = rodar();
  assert.equal(bom.status, 0, bom.stdout + bom.stderr);
  assert.match(bom.stdout, /1 campo\(s\) encontrado\(s\), 5 vazio\(s\), 0 reprovado/);
  const ruim = rodar('--arquivo', path.join(pasta, 'outro.json'));
  assert.equal(ruim.status, 1);
  assert.match(ruim.stdout, /museu \| horario \| .*7h/);

  const comEditorial = JSON.parse(fatos(HORARIO_BOM.valor));
  comEditorial.lugares[0].editorial = {
    historia: { texto: 'Aberto em 1920.', trecho: 'Muzej Primjer Radno vrijeme', url: URL_OFICIAL },
  };
  gravar('editorial.json', JSON.stringify(comEditorial));
  const semProva = rodar('--arquivo', path.join(pasta, 'editorial.json'));
  assert.equal(semProva.status, 1);
  assert.match(semProva.stdout, /museu \| editorial\.historia \| .*1920/);
  assert.match(semProva.stdout, /Editorial: 1 item\(ns\), 1 reprovado/);
});

test('horário escrito como "0900hrs" é lido como 9h', () => {
  const trecho = 'Monday to Sunday: 0900hrs till 1700hrs.';
  assert.deepEqual(numerosAusentes('horario', 'Todos os dias, 9h às 17h', trecho), []);
  assert.notDeepEqual(numerosAusentes('horario', 'Todos os dias, 9h às 18h', trecho), []);
});
