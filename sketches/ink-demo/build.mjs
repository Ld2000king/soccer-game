// Bundles the demo into one offline HTML file: sketches/ink-demo.html
// Needs three@0.170.0, esbuild and @fontsource/rubik in a node_modules folder; run from the folder that holds it:
//   node <repo>/sketches/ink-demo/build.mjs
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.join(here, '../..'), nm = path.join(process.cwd(), 'node_modules'), esbuild = createRequire(path.join(process.cwd(), 'x.js'))('esbuild');
// the game's own scripts are plain globals, so expose what the demo uses as a module
const game = { name: 'repo', setup(b) { b.onResolve({ filter: /^repo$/ }, () => ({ path: 'repo', namespace: 'repo' })); b.onLoad({ filter: /.*/, namespace: 'repo' }, () => ({ contents: ['data', 'crest'].map((f) => fs.readFileSync(path.join(repo, `js/${f}.js`), 'utf8')).join('\n') + '\nexport { CLUBS, clubCrestSVG, matchKits, skillUpgradeCost, STAT_LABELS, getLeague };' })); } };
const r = await esbuild.build({ entryPoints: [path.join(here, 'game/main.js')], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, nodePaths: [nm], plugins: [game] });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), read = (f) => fs.readFileSync(path.join(here, f), 'utf8');
const font = [['hebrew', 'U+0590-05FF,U+20AA,U+FB1D-FB4F'], ['latin', 'U+0000-024F,U+2000-206F']].map(([s, u]) => `@font-face{font-family:Rubik;font-weight:700 900;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(nm, `@fontsource/rubik/files/rubik-${s}-900-normal.woff2`)).toString('base64')}) format("woff2");unicode-range:${u}}`).join('');
const out = path.join(here, '../ink-demo.html'), html = read('game/index.html').replace('<!--STYLE-->', () => `<style>${font}${read('kit/ui.css')}${read('game/style.css')}</style>`).replace('<!--SCRIPT-->', () => `<script type="module">${js}</script>`);
fs.writeFileSync(out, html); console.log(out, Math.round(html.length / 1024) + ' KB');
