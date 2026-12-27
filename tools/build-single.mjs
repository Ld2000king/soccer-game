// Packs the whole game into one offline HTML file, for trying it out or sharing it.
// Needs esbuild and @fontsource/rubik in a node_modules folder; run from the folder that holds it:
//   node <repo>/tools/build-single.mjs out.html
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), nm = path.join(process.cwd(), 'node_modules'), esbuild = createRequire(path.join(process.cwd(), 'x.js'))('esbuild');
const read = (f) => fs.readFileSync(path.join(repo, f), 'utf8'), safe = (s) => s.replace(/<\/script/g, '<\\/script'), out = process.argv[2] || 'star-striker.html';
let html = read('index.html');
// the 3D modules as one script, with the players' model inside it
const FETCH = 'await fetch(new URL("../models/players.bin", import.meta.url)).then(r=>{ if(!r.ok) throw new Error("players.bin "+r.status); return r.arrayBuffer(); })';
if (!read('js/lowpoly.js').includes(FETCH)) throw new Error('js/lowpoly.js loads its model differently now: update FETCH');
const model = { name: 'model', setup(b) { b.onLoad({ filter: /js[\\/]lowpoly\.js$/ }, () => ({ resolveDir: path.join(repo, 'js'), contents: read('js/lowpoly.js').replace(FETCH, () => `Uint8Array.from(atob("${fs.readFileSync(path.join(repo, 'models/players.bin')).toString('base64')}"), c=> c.charCodeAt(0)).buffer`) })); } };
const mods = [...html.matchAll(/<script type="module" src="([^"]+)"><\/script>\n?/g)].map((m) => m[1]);
const r = await esbuild.build({ stdin: { contents: mods.map((m) => `import "./${m}";`).join(''), resolveDir: repo }, bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, plugins: [model] });
const font = [500, 700, 900].flatMap((w) => [['hebrew', 'U+0590-05FF,U+20AA,U+FB1D-FB4F'], ['latin', 'U+0000-024F,U+2000-206F']].map(([s, u]) => `@font-face{font-family:Rubik;font-weight:${w === 700 ? '600 700' : w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(nm, `@fontsource/rubik/files/rubik-${s}-${w}-normal.woff2`)).toString('base64')}) format("woff2");unicode-range:${u}}`)).join('');
html = html.replace(/<link rel="(manifest|icon|apple-touch-icon|preconnect)"[^>]*>\n?/g, '').replace(/<link href="https:\/\/fonts[^>]*>\n?/, () => `<style>${font}</style>\n`)
  .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>${read(f)}</style>`)
  .replace(/<script type="module" src="[^"]+"><\/script>\n?/g, '').replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>${safe(read(f))}</script>`)
  .replace('</title>', () => '</title>\n<meta name="claude:search" content="Star Striker, a Hebrew football career game: create a player, train, and play key match moments (shots, passes, dribbles, corners, penalties) by swiping. Flat cel-shaded 3D with ink outlines and sticker-style menus.">')
  .replace('</body>', () => `<script type="module">${safe(r.outputFiles[0].text)}</script>\n</body>`);
fs.writeFileSync(out, html); console.log(out, Math.round(html.length / 1024) + ' KB');
