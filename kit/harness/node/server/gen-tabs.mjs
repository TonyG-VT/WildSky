#!/usr/bin/env node
// Makes the three other tabs a warm run keeps open (kit/m1-roost.yaml measurement.warm_runs: "a long article,
// an image gallery and a page with a looping animation"; DESIGN.md §6.2): kit/harness/pages/article.html,
// gallery.html and animation.html. Each page is self-contained and makes no requests: its own content
// security policy allows only its own inline style and script, by hash, and no other source at all. The
// output is the same bytes on every run (seeded, no dates), and the pages are committed.
//
//   node server/gen-tabs.mjs [--out DIR] [--check]
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseFlags } from '../lib/args.mjs';
import { defaults } from '../lib/paths.mjs';

// A small seeded generator (mulberry32), so every run writes the same pages.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

function page({ title, style, body, script }) {
  const csp = [
    "default-src 'none'",
    `style-src ${hash(style)}`,
    script ? `script-src ${hash(script)}` : null,
    "base-uri 'none'",
    "form-action 'none'",
  ]
    .filter(Boolean)
    .join('; ');
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${title}</title>`,
    `<style>${style}</style>`,
    '</head>',
    '<body>',
    '<!-- Made by kit/harness/node/server/gen-tabs.mjs: one of the three other tabs a warm run keeps open. It makes no requests. -->',
    body,
    script ? `<script>${script}</script>` : '',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

const WORDS = (
  'the a of and to in that it with as for on was is by at from his her their its they this have had but not ' +
  'one all were when we there can an which more if out so up what about into than them could some would ' +
  'other time very then first made over did many after down only most also through back after much where ' +
  'before right too means old any same tell boy follow came want show around form three small set put end ' +
  'does another well large must big even such because turn here why ask went men read need land different ' +
  'home move try kind hand picture again change off play spell air away animal house point page letter ' +
  'mother answer found study still learn should world high every near add food between own below country ' +
  'plant last school father keep tree never start city earth eye light thought head under story saw left ' +
  'few while along might close something seem next hard open example begin life always those both paper ' +
  'together got group often run important until children side feet car mile night walk white sea began grow ' +
  'took river four carry state once book hear stop without second later miss idea enough eat face watch far ' +
  'really almost let above girl sometimes mountain cut young talk soon list song being leave family brass ' +
  'gear spring wheel lantern harbor ferry cloud island bridge market bakery orchard meadow tower bell clock ' +
  'kite sail rope ladder garden window lamp stair chimney pond willow stone path wind weather morning evening'
).split(' ');

function sentence(r) {
  const n = 6 + Math.floor(r() * 13);
  const w = [];
  for (let i = 0; i < n; i++) w.push(WORDS[Math.floor(r() * WORDS.length)]);
  if (n > 9 && r() < 0.4) w[Math.floor(n / 2)] += ',';
  const s = w.join(' ');
  return s[0].toUpperCase() + s.slice(1) + (r() < 0.08 ? '?' : '.');
}

const titleCase = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function article() {
  const r = rng(20261027);
  const parts = [];
  parts.push('<header><h1>A Long Article</h1><p class="lede">A fixed, generated article that stands in for an ordinary long read in a background tab while the harness measures a build.</p></header>');
  parts.push('<main>');
  for (let s = 0; s < 36; s++) {
    const heading = titleCase(Array.from({ length: 3 + Math.floor(r() * 4) }, () => WORDS[Math.floor(r() * WORDS.length)]).join(' '));
    parts.push(`<section id="s${s + 1}"><h2>${s + 1}. ${heading}</h2>`);
    const paras = 3 + Math.floor(r() * 6);
    for (let p = 0; p < paras; p++) {
      const k = 3 + Math.floor(r() * 5);
      parts.push(`<p>${Array.from({ length: k }, () => sentence(r)).join(' ')}</p>`);
      if (r() < 0.12) {
        const items = 3 + Math.floor(r() * 4);
        parts.push(`<ul>${Array.from({ length: items }, () => `<li>${sentence(r)}</li>`).join('')}</ul>`);
      }
      if (r() < 0.06) {
        const head = ['Item', 'Count', 'Weight', 'Note'];
        const rows = Array.from({ length: 5 }, () => {
          const word = WORDS[Math.floor(r() * WORDS.length)];
          return `<tr><td>${titleCase(word)}</td><td>${1 + Math.floor(r() * 99)}</td><td>${(r() * 9).toFixed(2)}</td><td>${WORDS[Math.floor(r() * WORDS.length)]}</td></tr>`;
        }).join('');
        parts.push(`<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`);
      }
    }
    parts.push('</section>');
  }
  parts.push('</main><footer><p>End of the article.</p></footer>');
  const style =
    'body{margin:0;background:#fbfaf7;color:#222;font:18px/1.6 Georgia,serif}header,main,footer{max-width:42rem;margin:0 auto;padding:0 1rem}' +
    'h1{font-size:2.4rem;margin:2rem 0 .5rem}h2{margin-top:2.5rem}.lede{font-size:1.2rem;color:#555}' +
    'table{border-collapse:collapse;margin:1rem 0}td,th{border:1px solid #ccc;padding:.25rem .6rem}footer{color:#777;padding-bottom:3rem}';
  return page({ title: 'M1 harness tab: a long article', style, body: parts.join('\n') });
}

export function gallery() {
  const r = rng(7031);
  const n = 30;
  const tiles = [];
  for (let i = 0; i < n; i++) {
    const seed = 1 + Math.floor(r() * 2147483646);
    tiles.push(`<figure><canvas width="400" height="260" data-seed="${seed}"></canvas><figcaption>Picture ${i + 1}</figcaption></figure>`);
  }
  const style =
    'body{margin:0;background:#1d1f24;color:#ddd;font:15px/1.4 system-ui,sans-serif}h1{font-weight:500;margin:1.5rem}' +
    '.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(400px,1fr));gap:16px;padding:0 1.5rem 2rem}' +
    'figure{margin:0;background:#2a2d33;border-radius:6px;overflow:hidden}canvas{display:block;width:100%;height:auto}figcaption{padding:.5rem .75rem}';
  const script = `(function(){
function rng(a){a=a>>>0;return function(){a=(a+0x6d2b79f5)>>>0;var t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function draw(c){var r=rng(Number(c.dataset.seed)),d=window.devicePixelRatio||1,w=400,h=260;c.width=w*d;c.height=h*d;var g=c.getContext('2d');g.scale(d,d);
var hue=Math.floor(r()*360),sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,'hsl('+hue+',55%,'+(55+r()*20)+'%)');sky.addColorStop(1,'hsl('+((hue+40)%360)+',60%,85%)');g.fillStyle=sky;g.fillRect(0,0,w,h);
g.fillStyle='rgba(255,240,200,0.9)';g.beginPath();g.arc(40+r()*320,30+r()*60,12+r()*22,0,Math.PI*2);g.fill();
for(var k=0;k<5;k++){g.fillStyle='rgba(255,255,255,'+(0.4+r()*0.4)+')';var cx=r()*w,cy=20+r()*90;for(var j=0;j<4;j++){g.beginPath();g.ellipse(cx+j*14,cy+(j%2)*4,18+r()*16,9+r()*8,0,0,Math.PI*2);g.fill();}}
for(var l=0;l<3;l++){g.fillStyle='hsl('+((hue+120+l*15)%360)+','+(30+l*10)+'%,'+(45-l*10)+'%)';g.beginPath();g.moveTo(0,h);var y=h*(0.55+l*0.12);for(var x=0;x<=w;x+=20){y+=(r()-0.5)*18;g.lineTo(x,Math.max(h*0.35,Math.min(h-10,y)));}g.lineTo(w,h);g.closePath();g.fill();}}
var cs=document.querySelectorAll('canvas[data-seed]');for(var i=0;i<cs.length;i++)draw(cs[i]);})();`;
  return page({
    title: 'M1 harness tab: an image gallery',
    style,
    body: `<h1>Image Gallery</h1>\n<div class="grid">\n${tiles.join('\n')}\n</div>`,
    script,
  });
}

export function animation() {
  const style =
    'html,body{margin:0;height:100%;background:#0e1a2b;overflow:hidden}canvas{position:fixed;inset:0;width:100%;height:100%}' +
    '.badge{position:fixed;right:24px;bottom:24px;width:64px;height:64px;border:8px dotted #f2c14e;border-radius:50%;animation:spin 6s linear infinite}' +
    '@keyframes spin{to{transform:rotate(360deg)}}';
  const script = `(function(){
var c=document.getElementById('a'),g=c.getContext('2d'),d=1,W=0,H=0;
function size(){d=window.devicePixelRatio||1;W=window.innerWidth;H=window.innerHeight;c.width=Math.round(W*d);c.height=Math.round(H*d);}
size();window.addEventListener('resize',size);
var gears=[];for(var i=0;i<9;i++){gears.push({x:0.1+0.1*i,y:0.35+0.3*((i*7)%3)/2,r:30+((i*37)%5)*14,t:8+((i*11)%5)*2,s:(i%2?1:-1)*(0.4+0.1*(i%4))});}
function gear(x,y,r,teeth,a){g.beginPath();for(var k=0;k<teeth*2;k++){var rr=k%2?r:r*1.18,aa=a+k*Math.PI/teeth;g.lineTo(x+rr*Math.cos(aa),y+rr*Math.sin(aa));}g.closePath();g.fill();g.beginPath();g.arc(x,y,r*0.3,0,Math.PI*2);g.fillStyle='#0e1a2b';g.fill();}
function frame(ms){var t=ms/1000;g.setTransform(d,0,0,d,0,0);var sky=g.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#1b3358');sky.addColorStop(1,'#5f86b5');g.fillStyle=sky;g.fillRect(0,0,W,H);
for(var k=0;k<7;k++){var x=((k*190+t*(18+k*4))%(W+240))-120,y=60+k*45;g.fillStyle='rgba(255,255,255,0.35)';g.beginPath();g.ellipse(x,y,90,22,0,0,Math.PI*2);g.fill();}
for(var i=0;i<gears.length;i++){var q=gears[i];g.fillStyle='hsl('+(35+i*6)+',70%,'+(50+i*3)+'%)';gear(q.x*W,q.y*H,q.r,q.t,t*q.s);}
var px=W/2,py=H*0.12,ang=Math.sin(t*2.2)*0.6;g.strokeStyle='#f2c14e';g.lineWidth=4;g.beginPath();g.moveTo(px,py);g.lineTo(px+Math.sin(ang)*160,py+Math.cos(ang)*160);g.stroke();
g.fillStyle='#f2c14e';g.beginPath();g.arc(px+Math.sin(ang)*160,py+Math.cos(ang)*160,16,0,Math.PI*2);g.fill();requestAnimationFrame(frame);}
requestAnimationFrame(frame);})();`;
  return page({
    title: 'M1 harness tab: a looping animation',
    style,
    body: '<canvas id="a"></canvas>\n<div class="badge"></div>',
    script,
  });
}

export const GENERATORS = { 'article.html': article, 'gallery.html': gallery, 'animation.html': animation };

export function generateTabs(outDir) {
  mkdirSync(outDir, { recursive: true });
  const written = [];
  for (const [name, make] of Object.entries(GENERATORS)) {
    const text = make();
    writeFileSync(join(outDir, name), text);
    written.push({ name, bytes: Buffer.byteLength(text) });
  }
  return written;
}

export function checkTabs(dir) {
  const differ = [];
  for (const [name, make] of Object.entries(GENERATORS)) {
    const p = join(dir, name);
    if (!existsSync(p) || readFileSync(p, 'utf8') !== make()) differ.push(name);
  }
  return differ;
}

async function main(argv) {
  const { values } = parseFlags(argv, { out: { type: 'string' }, check: { type: 'boolean' } });
  const out = values.out ?? defaults().pages;
  if (values.check) {
    const differ = checkTabs(out);
    if (differ.length) {
      console.error(`these tab pages differ from what gen-tabs makes: ${differ.join(', ')}`);
      return 1;
    }
    console.log('the tab pages match');
    return 0;
  }
  for (const w of generateTabs(out)) console.log(`${join(out, w.name)}  ${w.bytes} bytes`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => {
    console.error(err.message);
    process.exit(err.name === 'UsageError' ? 2 : 1);
  });
}
