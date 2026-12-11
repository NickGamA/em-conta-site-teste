// Monta a pasta public/ do site de teste do Em Conta.
// Uso no build: node build.mjs
// A página vai comprimida em texto (pagina.gz.b64): a API do GitHub trunca
// binário, e assim o repositório não precisa de PNG nem de HTML gigante.
import { gunzipSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const destino = join(aqui, 'public');
await mkdir(join(destino, 'icons'), { recursive: true });

const pagina = gunzipSync(Buffer.from((await readFile(join(aqui, 'pagina.gz.b64'), 'utf8')).trim(), 'base64'));
await writeFile(join(destino, 'index.html'), pagina);
await writeFile(join(destino, 'manifest.webmanifest'), await readFile(join(aqui, 'manifest.webmanifest')));

const ativos = JSON.parse(await readFile(join(aqui, 'site_assets.json'), 'utf8'));
for (const [nome, base64] of Object.entries(ativos)) {
  await writeFile(join(destino, 'icons', `${nome}.png`), Buffer.from(base64, 'base64'));
}
console.log(`site gerado em ${destino} (${pagina.length} bytes de página)`);
