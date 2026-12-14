// اختبار انحدار لحد الهيرو 90: نحقن خمسة عيوب حقيقية واحد واحد، ونشوف البوابة
// بترفضهم ولا بتعدّيهم. كل عيب بيتشال بعد ما يتقاس، والملفات بترجع بـgit checkout.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';

const run = () => { try { const out = execFileSync('node', ['qa/store-qa.mjs'], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}); return {code: 0, out}; } catch (error) { return {code: error.status ?? 1, out: String(error.stdout || '') + String(error.stderr || '')}; } };
const restore = () => execFileSync('git', ['checkout', '--', 'data/products.json', 'products'], {stdio: 'ignore'});
const baseline = run();
console.log(`الأساس: exit=${baseline.code} — ${baseline.out.trim().split('\n').pop()}`);
let caught = 0;
const defects = [
  ['هيرو أطول من 90 كلمة', () => {
    const page = 'products/business-os-unified/index.html';
    const html = fs.readFileSync(page, 'utf8');
    const filler = ' كلمة '.repeat(45);
    fs.writeFileSync(page, html.replace('</section>', filler + '</section>'));
  }],
  ['سعر خارج سلّم 149/299/499/699', () => {
    const p = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
    const list = Array.isArray(p) ? p : p.products;
    const target = list.find((x) => x.slug === 'restock-desk');
    target.price = 333; if (target.commerce) target.commerce.price = 333;
    fs.writeFileSync('data/products.json', JSON.stringify(p, null, 2));
  }],
  ['سعر أعلى الصفحة مختلف عن السجل', () => {
    const p = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
    const list = Array.isArray(p) ? p : p.products;
    list.find((x) => x.slug === 'inventory-system').price = 299;
    fs.writeFileSync('data/products.json', JSON.stringify(p, null, 2));
  }],
  ['صفحة منتج ناقصة', () => {
    const p = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
    const list = Array.isArray(p) ? p : p.products;
    list.find((x) => x.slug === 'career-kit').product_url = 'products/does-not-exist/';
    fs.writeFileSync('data/products.json', JSON.stringify(p, null, 2));
  }],
  ['توفير معلن مش مطابق للفرق', () => {
    const p = JSON.parse(fs.readFileSync('data/products.json', 'utf8'));
    const list = Array.isArray(p) ? p : p.products;
    const t = list.find((x) => x.commerce && x.commerce.list_price);
    t.commerce.savings = 1;
    fs.writeFileSync('data/products.json', JSON.stringify(p, null, 2));
  }],
];
for (const [name, inject] of defects) {
  restore();
  inject();
  const result = run();
  const line = (result.out.match(/ - [^\n]+/) || [''])[0].trim();
  const refused = result.code !== 0;
  if (refused) caught += 1;
  console.log(`${refused ? 'رفضها' : 'عدّاها ✗'} | ${name} | exit=${result.code} | ${line.slice(0, 110)}`);
}
restore();
const after = run();
console.log(`بعد الرجوع: exit=${after.code} — الملفات رجعت سليمة`);
console.log(`${caught} من ${defects.length} عيوب حقيقية اترفضت`);
process.exit(caught === defects.length && baseline.code === 0 && after.code === 0 ? 0 : 1);
