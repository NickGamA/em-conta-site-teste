// Monta a pasta public/ do site de teste do Em Conta.
// Uso no build: node build.mjs
//
// A página vai comprimida em texto (pagina.gz.b64) porque a API do GitHub
// trunca arquivos grandes e não aceita binário. Os ícones são desenhados
// aqui mesmo (fundo arredondado + gráfico em linha) e gravados em PNG,
// sem dependências: só o zlib do próprio Node.
import { gunzipSync, deflateSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const destino = join(aqui, 'public');

const FUNDO = [0x15, 0x47, 0x35];
const CARTAO = [0x20, 0x63, 0x48];
const TINTA = [0xf1, 0xf7, 0xe3];
const TRACOS = [
  [[0.28, 0.62], [0.43, 0.46], [0.55, 0.56], [0.72, 0.36]],
  [[0.58, 0.36], [0.72, 0.36], [0.72, 0.5]],
];

function distanciaSegmento(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const comp = dx * dx + dy * dy;
  const t = comp === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / comp));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.hypot(px - x, py - y);
}

// Cobertura do cartão arredondado: 1 dentro, 0 fora.
function dentroDoCartao(px, py, raio, limite) {
  const dx = Math.abs(px - 0.5) - limite;
  const dy = Math.abs(py - 0.5) - limite;
  const fora = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - raio;
  return Math.max(dx, dy, fora) <= 0;
}

function desenharIcone(lado, maskable = false) {
  const px = Buffer.alloc(lado * lado * 4);
  const amostras = 3; // antialiasing por supersampling
  const raio = 0.18, limite = 0.5 - 0.085, meiaCaneta = 0.0235;
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < amostras; sy++) {
        for (let sx = 0; sx < amostras; sx++) {
          const u = (x + (sx + 0.5) / amostras) / lado;
          const v = (y + (sy + 0.5) / amostras) / lado;
          let cor = FUNDO;
          if (!maskable && dentroDoCartao(u, v, raio, limite)) cor = CARTAO;
          for (const trecho of TRACOS) {
            for (let i = 0; i < trecho.length - 1; i++) {
              const [ax, ay] = trecho[i], [bx, by] = trecho[i + 1];
              if (distanciaSegmento(u, v, ax, ay, bx, by) <= meiaCaneta) cor = TINTA;
            }
          }
          r += cor[0]; g += cor[1]; b += cor[2];
        }
      }
      const total = amostras * amostras;
      const i = (y * lado + x) * 4;
      px[i] = Math.round(r / total);
      px[i + 1] = Math.round(g / total);
      px[i + 2] = Math.round(b / total);
      px[i + 3] = 255;
    }
  }
  return px;
}

let tabelaCrc = null;
function crc32(buf) {
  if (!tabelaCrc) {
    tabelaCrc = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabelaCrc[n] = c;
    }
  }
  let c = ~0;
  for (const byte of buf) c = tabelaCrc[(c ^ byte) & 0xff] ^ (c >>> 8);
  return ~c;
}

function bloco(tipo, dados) {
  const tamanho = Buffer.alloc(4);
  tamanho.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(tipo, 'ascii'), dados])) >>> 0);
  return Buffer.concat([tamanho, Buffer.from(tipo, 'ascii'), dados, crc]);
}

function png(lado, maskable = false) {
  const pixels = desenharIcone(lado, maskable);
  const passo = lado * 4 + 1;
  const linhas = Buffer.alloc(lado * passo);
  for (let y = 0; y < lado; y++) {
    linhas[y * passo] = 0; // filtro "none"
    pixels.copy(linhas, y * passo + 1, y * lado * 4, (y + 1) * lado * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0);
  ihdr.writeUInt32BE(lado, 4);
  ihdr[8] = 8;  // bits por canal
  ihdr[9] = 6;  // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(linhas, { level: 9 })),
    bloco('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir(join(destino, 'icons'), { recursive: true });

const pagina = gunzipSync(Buffer.from((await readFile(join(aqui, 'pagina.gz.b64'), 'utf8')).trim(), 'base64'));
await writeFile(join(destino, 'index.html'), pagina);
await writeFile(join(destino, 'manifest.webmanifest'), await readFile(join(aqui, 'manifest.webmanifest')));

for (const [nome, lado, maskable] of [
  ['apple-touch-icon', 180, false],
  ['em-conta-192', 192, false],
  ['em-conta-512', 512, false],
  ['em-conta-maskable', 512, true],
]) {
  await writeFile(join(destino, 'icons', `${nome}.png`), png(lado, maskable));
}

console.log(`site gerado em ${destino} (${pagina.length} bytes de página)`);
