import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ROOT, lerCopias } from '../comum.mjs';
import { lerRobots, robotsPermite } from '../robots.mjs';
import { decodificar, htmlParaTexto } from '../texto.mjs';

const LONGO = 'Texto da página de teste, com horário e preço. '.repeat(12);

test('texto da página: sem código, com acentos, tabela e hora em expoente', () => {
  const texto = htmlParaTexto(
    '<title>Muzej</title><script>var x=1</script><style>a{}</style><p>Ulaz&nbsp;<b>5</b>&euro;</p>' +
      '<table><tr><td>Pon</td><td>09<sup>00</sup>-17<sup>00</sup></td></tr></table>&Scaron;kola',
  );
  assert.equal(texto, 'Muzej\n\nUlaz 5€\n\nPon\t09⁰⁰-17⁰⁰\n\nŠkola');
});

test('texto da página: respeita o alfabeto declarado', () => {
  const bytes = Buffer.from([0x3c, 0x70, 0x3e, 0x8a, 0x6b]);
  assert.equal(decodificar(bytes, 'text/html; charset=windows-1250'), '<p>Šk');
});

test('robots.txt: grupo certo, regra mais longa, curinga e intervalo', () => {
  const robots = lerRobots(
    'User-agent: Outro\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 3\nDisallow: /privado\nAllow: /privado/mapa\nDisallow: /*.pdf$',
    'ColetaGuia',
  );
  const permite = (caminho) => robotsPermite(robots, `https://x.exemplo${caminho}`);
  assert.equal(robots.intervaloS, 3);
  assert.equal(permite('/visita'), true);
  assert.equal(permite('/privado/a'), false);
  assert.equal(permite('/privado/mapa'), true);
  assert.equal(permite('/a.pdf'), false);
  assert.equal(permite('/a.pdf?x=1'), true);
  const proprio = lerRobots(
    'User-agent: *\nDisallow:\n\nUser-agent: coletaguia\nDisallow: /',
    'ColetaGuia',
  );
  assert.equal(robotsPermite(proprio, 'https://x.exemplo/'), false);
});

test('comando: baixa, classifica cada página e guarda só o texto no cache', async (t) => {
  const pedidos = [];
  const servidor = http.createServer((req, res) => {
    pedidos.push(req.url);
    const html = (corpo, status = 200) => {
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
      res.end(corpo);
    };
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('User-agent: *\nDisallow: /proibida');
    } else if (req.url === '/boa') html(`<p>${LONGO}</p>`);
    else if (req.url === '/muda') {
      res.writeHead(302, { location: '/boa' });
      res.end();
    } else if (req.url === '/conta') {
      res.writeHead(302, { location: '/login?volta=/conta' });
      res.end();
    } else if (req.url === '/negada') html('nada', 403);
    else if (req.url === '/captcha') html('<title>Just a moment...</title>');
    else html('não existe', 404);
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'coleta-'));
  t.after(() => {
    servidor.close();
    fs.rmSync(pasta, { recursive: true, force: true });
  });

  const paginas = (...caminhos) => caminhos.map((c) => ({ url: base + c, tipo: 'oficial' }));
  fs.writeFileSync(
    path.join(pasta, 'candidatos.json'),
    JSON.stringify({
      pais: 'ME',
      lugares: [
        {
          slug: 'um',
          regionId: 'baia',
          piloto: true,
          paginas: paginas('/boa', '/proibida', '/sumiu'),
        },
        {
          slug: 'dois',
          regionId: 'norte',
          paginas: paginas('/boa', '/muda', '/negada', '/captcha', '/conta'),
        },
      ],
    }),
  );
  const rodar = (...args) =>
    new Promise((resolve) => {
      let saida = '';
      const processo = spawn(
        'node',
        [path.join(ROOT, 'scripts/coleta/baixar.mjs'), 'ME', '--pasta', pasta, ...args],
        { env: { ...process.env, COLETA_PAUSA_MS: '0', NO_PROXY: '127.0.0.1' } },
      );
      processo.stdout.on('data', (d) => (saida += d));
      processo.stderr.on('data', (d) => (saida += d));
      processo.on('close', (codigo) => resolve({ codigo, saida }));
    });
  const estados = () =>
    Object.fromEntries(
      JSON.parse(fs.readFileSync(path.join(pasta, 'paginas-status.json'), 'utf8')).paginas.map(
        (p) => [`${p.slug}${new URL(p.url).pathname}`, p.estado],
      ),
    );

  const piloto = await rodar('--lote', 'piloto');
  assert.equal(piloto.codigo, 0, piloto.saida);
  assert.deepEqual(estados(), {
    'um/boa': 'abriu',
    'um/proibida': 'recusada',
    'um/sumiu': 'falhou',
  });
  assert.ok(!pedidos.includes('/proibida'), 'não pede página que o robots.txt proíbe');

  const norte = await rodar('--regiao', 'norte');
  assert.equal(norte.codigo, 0, norte.saida);
  // A outra região continua no resumo
  assert.deepEqual(estados(), {
    'um/boa': 'abriu',
    'um/proibida': 'recusada',
    'um/sumiu': 'falhou',
    'dois/boa': 'abriu',
    'dois/muda': 'abriu',
    'dois/negada': 'recusada',
    'dois/captcha': 'recusada',
    'dois/conta': 'recusada',
  });
  const copias = lerCopias(path.join(pasta, 'cache'), 'dois');
  assert.deepEqual(
    copias.map((c) => [c.nome, c.url]),
    [
      ['1.txt', `${base}/boa`],
      ['2.txt', `${base}/muda`],
    ],
  );
  assert.equal(copias[1].texto.trim(), LONGO.trim());

  // No mesmo dia, o que já abriu não é pedido de novo
  const antes = pedidos.filter((p) => p === '/boa').length;
  await rodar('--regiao', 'norte');
  assert.equal(pedidos.filter((p) => p === '/boa').length, antes);
  assert.equal(lerCopias(path.join(pasta, 'cache'), 'dois').length, 2);

  const errada = await rodar('--regiao', 'sul');
  assert.equal(errada.codigo, 1);
  assert.match(errada.saida, /Região desconhecida/);
});
