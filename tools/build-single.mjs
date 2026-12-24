// tools/build-single.mjs — يبني نسخة «مذكرتي 2027» بملف HTML واحد يعمل بالنقر المزدوج (file://) دون خادم.
// الاستخدام (من مجلد pwa):  npm run build:single
// الناتج: download/Mazkirati2027-offline.html  (يحتاج تثبيت الاعتماديات مرة واحدة: npm install)
// كل شيء يدخل في الملف: CSS + الخطوط + الأيقونات + وحدات JS (مجمّعة عبر esbuild). لا manifest ولا Service Worker.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outFile = join(root, 'download', 'Mazkirati2027-offline.html');

const MIME = {
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp'
};

async function dataUri(relPath) {
  const abs = join(root, relPath);
  const bytes = await readFile(abs);
  const ext = relPath.slice(relPath.lastIndexOf('.')).toLowerCase();
  return `data:${MIME[ext] || 'application/octet-stream'};base64,${bytes.toString('base64')}`;
}

async function main() {
  const started = Date.now();
  let html = await readFile(join(root, 'index.html'), 'utf8');
  let css = await readFile(join(root, 'css', 'styles.css'), 'utf8');

  // 1) الخطوط داخل CSS
  const fontRefs = [...new Set([...css.matchAll(/url\((['"]?)\.\.\/fonts\/([^'")]+)\1\)/g)].map(m => m[2]))];
  for (const name of fontRefs) {
    const uri = await dataUri(join('fonts', name));
    css = css.replaceAll(`../fonts/${name}`, uri);
  }
  if (/\.\.\/fonts\//.test(css)) throw new Error('بقي مرجع خط خارجي في CSS');

  // 2) تجميع وحدات JS في IIFE واحد
  const bundle = await build({
    entryPoints: [join(root, 'js', 'app.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    charset: 'utf8',
    minify: true,
    legalComments: 'none',
    write: false,
    logLevel: 'silent'
  });
  let js = bundle.outputFiles[0].text;

  // 3) الأيقونات المشار إليها كنصوص داخل JS/HTML → data URI
  const iconRefs = [...new Set([...js.matchAll(/\.\/icons\/([A-Za-z0-9._-]+)/g)].map(m => m[1])
    .concat([...html.matchAll(/\.\/icons\/([A-Za-z0-9._-]+)/g)].map(m => m[1])))];
  const iconUris = {};
  for (const name of iconRefs) iconUris[name] = await dataUri(join('icons', name));
  for (const [name, uri] of Object.entries(iconUris)) {
    js = js.replaceAll(`./icons/${name}`, uri);
  }
  if (/\.\/icons\//.test(js)) throw new Error('بقي مرجع أيقونة خارجي في JS');

  // 4) تعديلات index.html
  // إزالة روابط manifest / apple-touch (لا معنى لها في ملف محلي) واستبدال الأيقونة بـ data URI
  html = html.replace(/^\s*<link rel="manifest"[^>]*>\s*$/m, '');
  html = html.replace(/<link rel="icon" type="image\/png" sizes="32x32" href="\.\/icons\/favicon-32\.png">/,
    `<link rel="icon" type="image/png" href="${iconUris['favicon-32.png'] || ''}">`);
  html = html.replace(/<link rel="apple-touch-icon" href="\.\/icons\/apple-touch-icon\.png">/,
    `<link rel="apple-touch-icon" href="${iconUris['apple-touch-icon.png'] || ''}">`);
  // إزالة تحذير file:// (النسخة المفردة تعمل أصلًا على file://) وتعطيل عامل الخدمة
  html = html.replace(/\s*<script>\s*\/\/ فتح الملف بالنقر المزدوج[\s\S]*?<\/script>/, '');
  html = html.replace('<html lang="ar" dir="rtl">', '<html lang="ar" dir="rtl" data-single="1">');
  // CSS مضمّن
  html = html.replace(/<link rel="stylesheet" href="\.\/css\/styles\.css">/, () => `<style>\n${css}\n</style>`);
  // JS مضمّن
  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  html = html.replace(/<script type="module" src="\.\/js\/app\.js"><\/script>/, () => `<script>\n${safeJs}\n</script>`);
  // روابط APK: الملف المفرد يوضع بجانب APK في مجلد download
  html = html.replaceAll('./download/Mazkirati2027-v1.1.0-debug.apk', './Mazkirati2027-v1.1.0-debug.apk');
  html = html.replace('– التخلية قبل التحلية</title>', '– التخلية قبل التحلية (نسخة الملف الواحد)</title>');

  if (/type="module"|rel="manifest"|\.\/css\/styles\.css|\.\/js\/app\.js/.test(html)) {
    throw new Error('بقي مرجع خارجي في الملف المفرد');
  }
  const leftover = html.match(/(?:src|href)="\.\/(?!Mazkirati2027)[^"]+"/g);
  if (leftover) throw new Error('بقيت مراجع نسبية: ' + leftover.join(', '));

  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, html, 'utf8');
  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(0);
  console.log(`built ${outFile} (${kb} KB) in ${Date.now() - started} ms`);
}

main().catch(err => {
  console.error('build-single failed:', err.message);
  process.exit(1);
});
