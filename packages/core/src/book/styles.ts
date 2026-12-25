import { PRINT_ROW_GAP_MM, PRINT_ROW_MAX_HEIGHT_MM } from './photoRows.js';

/**
 * Visual "Caderno de Bordo" do livro. Só CSS básico e estável, sem variáveis do app: este texto
 * vai dentro do arquivo e precisa continuar legível em navegadores que ainda não existem.
 */
export const BOOK_CSS = `
:root{color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:#f6f1e7;color:#1c2a30;font:17px/1.65 'Bordo Sans',system-ui,-apple-system,'Segoe UI',sans-serif;overflow-wrap:break-word}
h1,h2,h3,h4{font-family:'Bordo Serif',Georgia,'Times New Roman',serif;line-height:1.15;margin:0;font-weight:700;text-wrap:balance}
p{margin:0 0 .8em}
p:last-child{margin-bottom:0}
img{display:block;max-width:100%}
.eyebrow{margin:0 0 .5rem;font-size:.82rem;font-weight:600;letter-spacing:.04em;color:#a8431f}
.cover{position:relative;display:flex;align-items:flex-end;min-height:100vh;min-height:100svh;background:#a8431f;color:#fffdf8;overflow:hidden}
.cover img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.cover.has-photo::after{content:'';position:absolute;inset:0;background:linear-gradient(to top,rgba(15,30,36,.88),rgba(15,30,36,.45) 45%,rgba(15,30,36,.05) 80%)}
.cover-text{position:relative;z-index:1;width:100%;max-width:60rem;margin:0 auto;padding:4rem 1.5rem}
.cover .eyebrow{color:#fffdf8}
.cover h1{font-size:clamp(2.4rem,8vw,5rem);margin-bottom:1rem}
main{max-width:60rem;margin:0 auto;padding:0 1.5rem}
.dedication{max-width:34rem;margin:5rem auto;text-align:center;font:1.35rem/1.6 'Bordo Serif',Georgia,serif}
.stats{display:flex;flex-wrap:wrap;gap:1.25rem 2.5rem;list-style:none;margin:3.5rem 0;padding:1.75rem 0;border:solid #cfc4ae;border-width:1px 0}
.stats strong{display:block;font:700 2rem/1.1 'Bordo Serif',Georgia,serif;color:#1f7a6f}
.stats span{font-size:.88rem;color:#4b5d64}
.route{position:relative;max-width:44rem;margin:0 auto 4rem;view-timeline-name:--route}
.route svg{display:block;width:100%;height:auto;border-radius:.6rem;background:#cfe0e0}
.route input{position:absolute;bottom:1rem;left:50%;width:1px;height:1px;margin:0;opacity:0}
.land{fill:#fffdf8;stroke:#cfc4ae;stroke-width:1;stroke-linejoin:round;fill-rule:evenodd}
.land.visited{fill:#f4d5c5;stroke:#d9a58c}
.leg{fill:none;stroke:#a8431f;stroke-width:3.5;stroke-linecap:round;stroke-dasharray:1}
.stop{transform-box:view-box}
.stop rect{fill:#1c2a30;stroke:#fffdf8;stroke-width:2}
.number{fill:#fffdf8;font-size:15px;font-weight:700;text-anchor:middle}
.name{fill:#1c2a30;font-weight:650;paint-order:stroke;stroke:#fffdf8;stroke-width:5px;stroke-linejoin:round}
.replay{display:none;width:max-content;margin:.9rem auto 0;padding:.55rem 1.1rem;border:1px solid #a8431f;border-radius:2rem;color:#a8431f;font-size:.92rem;font-weight:600;cursor:pointer}
.replay:hover{background:#a8431f;color:#fffdf8}
.route figcaption{text-align:center;font-size:.78rem}
.contents h2{font-size:1.5rem;margin-bottom:1rem}
.contents ol{list-style:none;margin:0;padding:0}
.contents a{display:flex;justify-content:space-between;align-items:baseline;gap:1rem;padding:.7rem 0;border-bottom:1px solid #e4dccb;color:inherit;text-decoration:none}
.contents b{flex-shrink:0;min-width:1.6rem;font-variant-numeric:tabular-nums;color:#a8431f}
.contents a span{flex:1}
.contents a:hover span,.contents a:focus-visible span{color:#a8431f;text-decoration:underline}
.contents small{flex-shrink:0;color:#4b5d64}
.chapter{padding-top:5rem}
.chapter>header{padding-bottom:1.25rem;border-bottom:3px solid #d9643a}
.chapter h2{font-size:clamp(2rem,6vw,3.25rem)}
.city-map{max-width:44rem;margin:2rem 0 0}
.city-map div{position:relative}
.city-map img{width:100%;height:auto;border-radius:.6rem;background:#e4dccb}
.city-map svg{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}
.trail,.trail-edge{fill:none;stroke-linejoin:round;stroke-linecap:round}
.trail-edge{stroke:#fffdf8;stroke-width:5;stroke-opacity:.8}
.trail{stroke:#a8431f;stroke-width:2.4}
.leader{stroke:#1f7a6f;stroke-width:1.5}
.spot{fill:#1f7a6f}
.place{fill:#1f7a6f;stroke:#fffdf8;stroke-width:1.8}
.place-number{fill:#fffdf8;font-size:15px;font-weight:700;text-anchor:middle}
.pin{display:inline-block;min-width:1.7em;margin-right:.15em;padding:0 .4em;border-radius:1em;background:#1f7a6f;color:#fffdf8;font:700 .8rem/1.7 'Bordo Sans',system-ui,sans-serif;text-align:center;vertical-align:.12em}
.day{margin-top:3rem}
.day h3{font-size:1.6rem;margin-bottom:.9rem}
.note{max-width:42rem}
.step{margin-top:2rem;padding-left:1.25rem;border-left:2px solid #2a9d8f}
.step h4{font-size:1.25rem;margin-bottom:.5rem}
.time{margin:0;font-size:.85rem;color:#4b5d64;font-variant-numeric:tabular-nums}
.stops{margin-top:2rem}
.stops h4{font-size:1.1rem;margin-bottom:.4rem}
.stops ul{margin:0;padding-left:1.2rem}
.stops .numbered{list-style:none;padding:0}
.more-photos{margin-top:2rem;font-size:1.1rem}
.photos{display:flex;flex-wrap:wrap;align-items:flex-start;gap:.75rem;margin-top:1.25rem}
.row{display:contents}
.photos figure{margin:0;flex:var(--r) 1 calc(var(--r)*13rem);max-width:min(100%,calc(var(--r)*34rem))}
.photos img{width:100%;height:auto;border-radius:.4rem;background:#e4dccb}
figcaption{margin-top:.4rem;font-size:.88rem;line-height:1.45;color:#4b5d64}
footer{margin-top:6rem;padding:2rem 1.5rem 3rem;text-align:center;font-size:.85rem;color:#4b5d64}
@media screen and (prefers-reduced-motion:no-preference){
#r0:checked~[for=r1],#r2:checked~[for=r1],#r1:checked~[for=r2]{display:block}
.route input:focus-visible~.replay{outline:3px solid #2a9d8f;outline-offset:2px}
@supports (animation-timeline:view()) and (animation-range:contain 0% contain 50%){
#r0:checked~svg .leg{animation:draw-s 1s linear both;animation-timeline:--route;animation-range:contain calc(var(--i)/var(--n)*55%) contain calc((var(--i) + 1)/var(--n)*55%)}
#r0:checked~svg .stop[style]{animation:show-s 1s linear both;animation-timeline:--route;animation-range:contain calc(var(--i)/var(--n)*55%) contain calc((var(--i) + .2)/var(--n)*55%)}
}
#r1:checked~svg .leg{animation:draw-a var(--t) ease-in-out calc(var(--i)*var(--t)) both}
#r2:checked~svg .leg{animation:draw-b var(--t) ease-in-out calc(var(--i)*var(--t)) both}
#r1:checked~svg .stop[style]{animation:show-a .3s ease-out calc(var(--i)*var(--t)) both}
#r2:checked~svg .stop[style]{animation:show-b .3s ease-out calc(var(--i)*var(--t)) both}
}
.route{--t:min(1.3s,calc(12s/var(--n)))}
@keyframes draw-s{from{stroke-dashoffset:1;opacity:0}1%{opacity:1}to{stroke-dashoffset:0}}
@keyframes draw-a{from{stroke-dashoffset:1;opacity:0}1%{opacity:1}to{stroke-dashoffset:0}}
@keyframes draw-b{from{stroke-dashoffset:1;opacity:0}1%{opacity:1}to{stroke-dashoffset:0}}
@keyframes show-s{from{opacity:0;transform:scale(.4)}}
@keyframes show-a{from{opacity:0;transform:scale(.4)}}
@keyframes show-b{from{opacity:0;transform:scale(.4)}}
@media (max-width:40rem){.route{margin-left:-1.5rem;margin-right:-1.5rem}.route svg{border-radius:0}.city-map{margin-left:-1.5rem;margin-right:-1.5rem}.city-map img{border-radius:0}.city-map figcaption{padding:0 1.5rem}body{font-size:16px}.step{padding-left:1rem}.photos figure{flex-basis:calc(var(--r)*9rem)}}
@page{size:A4 portrait;margin:18mm 16mm 20mm;@bottom-center{content:counter(page);font:9pt 'Bordo Sans',sans-serif;color:#4b5d64}}
@page:first{margin:0;@bottom-center{content:none}}
@media print{
body{background:#fff;font-size:10.5pt;line-height:1.55;orphans:3;widows:3}
main{max-width:none;padding:0}
.cover,.route svg,.stop rect,.city-map svg,.pin{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.cover{height:100vh;min-height:0;break-after:page}
.cover-text{max-width:none;padding:22mm 16mm}
.cover h1{font-size:40pt}
.dedication{margin:0 auto;padding-top:80mm;font-size:15pt;break-after:page}
.stats{margin:0 0 10mm;padding:6mm 0;break-inside:avoid}
.route{max-width:120mm;margin:0 auto 8mm;break-inside:avoid}
.route input,.route .replay{display:none}
.route svg{border-radius:.6rem}
.contents li{break-inside:avoid}
.contents h2{break-after:avoid}
.contents a{padding:2.2mm 0}
.chapter{break-before:page;padding-top:0}
.chapter h2{font-size:30pt}
.chapter>header,.day>header,.day h3,.step h4,.stops h4,.more-photos,.time{break-after:avoid;break-inside:avoid}
.city-map{max-width:150mm;margin:6mm 0 0;break-inside:avoid}
.pin{font-size:8pt}
.day{margin-top:9mm}
.day h3{font-size:17pt}
.note{max-width:none}
.step{margin-top:6mm;padding-left:4mm}
.step h4{font-size:13pt}
.stops{margin-top:6mm}
.stops li{break-inside:avoid}
.photos{display:block;margin-top:4mm}
.row{display:flex;align-items:flex-start;gap:${PRINT_ROW_GAP_MM}mm;max-width:calc(var(--sum)*${PRINT_ROW_MAX_HEIGHT_MM}mm);margin-bottom:${PRINT_ROW_GAP_MM}mm;break-inside:avoid}
.photos figure{flex:var(--r) 1 0;min-width:0;max-width:none}
.photos img{border-radius:1mm}
footer{margin-top:12mm;padding:0;break-inside:avoid}
}
`;
