/**
 * Trabalho de imagem sem instalar nada: usa o Chrome que já vem no computador do GitHub
 * (folhas de comparação e teste de preto e branco).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NAVEGADORES = [process.env.CHROME_BIN, 'google-chrome', 'chromium', 'chromium-browser'];

/** Abre a página, deixa o script dela terminar e devolve o texto de `<pre id="r">`. */
function rodarPagina(html) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'fotos-'));
  const arquivo = path.join(pasta, 'p.html');
  fs.writeFileSync(arquivo, html);
  try {
    for (const navegador of NAVEGADORES.filter(Boolean)) {
      const r = spawnSync(
        navegador,
        ['--headless', '--no-sandbox', '--disable-gpu', '--virtual-time-budget=60000', '--dump-dom', `file://${arquivo}`],
        { encoding: 'utf8', maxBuffer: 200 * 1024 * 1024, timeout: 180_000 },
      );
      if (r.error?.code === 'ENOENT') continue;
      const achado = r.stdout?.match(/<pre id="r">([^<]+)<\/pre>/);
      if (achado) return achado[1];
      throw new Error(`Navegador não terminou: ${(r.stderr ?? r.error?.message ?? '').slice(-300)}`);
    }
    throw new Error('Nenhum navegador encontrado');
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
}

const dados = (arquivo) =>
  arquivo && fs.existsSync(arquivo)
    ? `data:image/jpeg;base64,${fs.readFileSync(arquivo).toString('base64')}`
    : null;

const CARREGAR = `const carregar=(s)=>new Promise((ok)=>{if(!s)return ok(null);const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=s});`;

/** Saturação média de cada foto, de 0 a 1; `null` = não abriu. */
export function saturacoes(arquivos) {
  const html = `<!doctype html><pre id="r"></pre><script>${CARREGAR}
(async()=>{const saida=[];for(const s of ${JSON.stringify(arquivos.map(dados))}){const i=await carregar(s);if(!i){saida.push(null);continue}
const c=document.createElement('canvas');c.width=c.height=48;const x=c.getContext('2d');x.drawImage(i,0,0,48,48);
const p=x.getImageData(0,0,48,48).data;let t=0;for(let k=0;k<p.length;k+=4){const a=Math.max(p[k],p[k+1],p[k+2]),b=Math.min(p[k],p[k+1],p[k+2]);t+=a?(a-b)/a:0}
saida.push(t/(p.length/4))}document.getElementById('r').textContent=JSON.stringify(saida)})()</script>`;
  return JSON.parse(rodarPagina(html));
}

/** Grade de fotos com legenda, 4 por linha, num JPEG. `quadros`: `[{ legenda, arquivo }]`. */
export function folha(quadros, destino, { colunas = 4, largura = 300, altura = 200 } = {}) {
  const lista = quadros.map((q) => ({ l: q.legenda, s: dados(q.arquivo) }));
  const html = `<!doctype html><meta charset="utf-8"><pre id="r"></pre><script>${CARREGAR}
(async()=>{const q=${JSON.stringify(lista)},N=${colunas},L=${largura},A=${altura},T=22;const c=document.createElement('canvas');
c.width=N*(L+8)+8;c.height=Math.ceil(q.length/N)*(A+T+8)+8;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
for(let n=0;n<q.length;n++){const px=8+(n%N)*(L+8),py=8+Math.floor(n/N)*(A+T+8);x.fillStyle='#ddd';x.fillRect(px,py+T,L,A);
x.fillStyle='#111';x.font='bold 15px sans-serif';x.fillText(q[n].l,px,py+16,L);const i=await carregar(q[n].s);
if(i){const e=Math.min(L/i.width,A/i.height);x.drawImage(i,px+(L-i.width*e)/2,py+T+(A-i.height*e)/2,i.width*e,i.height*e)}}
document.getElementById('r').textContent=c.toDataURL('image/jpeg',0.7)})()</script>`;
  const url = rodarPagina(html);
  fs.writeFileSync(destino, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
}
