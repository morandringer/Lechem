// Builds recipes.js from the verified manual data + Hebrew translations.
// Run: node build.js   (no dependencies)
const fs = require('fs');
const read = (f) => JSON.parse(fs.readFileSync(__dirname + '/data/' + f, 'utf8'));

const src = read('manual-en.json');   // transcribed twice from the SD-2511 UK manual page images, diffed, cross-checked
const menus = read('menus.json').menus;
const he = read('he.json');            // English string -> Hebrew
const extra = read('extra.json');      // recipes printed outside the recipe pages (sourdough starter, p.18)

const missing = new Set();
const t = (s) => { if (s == null || s === '') return s; if (he[s] == null) { missing.add(s); return s; } return he[s]; };

// Section notes belong to the page they are printed on.
const pageNotes = {};
for (const r of src) if (!r.name && r.section_notes) (pageNotes[r.page] ||= []).push(...r.section_notes);

// Page references and transcriber remarks don't help on the site (the site already shows what those pages say).
const DROP = /^(Turn to P\.?\s?\d|For addition of ingredients|Method steps are listed|Base dough only)/i;
const keep = (n) => !DROP.test(n);

const category = (p) => p <= 35 ? 'bread' : p <= 37 ? 'gf' : p <= 43 ? 'dough' : p <= 47 ? 'cake' : p === 48 ? 'jam' : 'compote';

// Filter tags, from the English ingredient names.
const has = (r, re) => r.ingredients.some((i) => re.test(i.name));
const FLOURS = [
  ['white', /strong white|plain flour|self raising|white bread flour|french/i],
  ['wholemeal', /wholemeal|whole ?wheat/i],
  ['brown', /brown bread flour|strong brown/i],
  ['granary', /granary|malted/i],
  ['rye', /\brye\b/i],
  ['spelt', /spelt/i],
  ['gf', /gluten free|wheat free/i],
  ['corn', /corn ?meal|polenta|maize/i],
  ['teff', /teff/i],
];
const EXTRAS = [
  ['fruit', /raisin|sultana|dried fruit|apricot|date|cherr|currant|mixed peel|cranberr|fig|mango chutney/i],
  ['nuts', /nut|almond|walnut|pecan|hazelnut|pine|marzipan/i],
  ['seeds', /seed|linseed|poppy|sesame|sunflower|pumpkin/i],
  ['cheese', /cheese|parmesan|cheddar|mozzarella|mozarella/i],
  ['olives', /olive(?!\s*oil)|olives/i],
  ['chocolate', /chocolate|cocoa/i],
  ['meat', /bacon|salami|pepperoni|pancetta|ham/i],
  ['herbs', /herb|rosemary|oregano|basil|pesto|thyme|garlic/i],
];
const tags = (r, cat) => {
  const flourIngs = r.ingredients.filter((i) => /flour|mix|meal/i.test(i.name));
  const flours = FLOURS.filter(([, re]) => flourIngs.some((i) => re.test(i.name))).map(([k]) => k);
  if (cat === 'gf') flours.push('gf');
  if (!flours.length && cat === 'dough') flours.push('white'); // variants built on the white enriched/tear & share dough
  const extras = EXTRAS.filter(([, re]) => r.ingredients.some((i) => re.test(i.name) && !/flour|oil\b/i.test(i.name))).map(([k]) => k);
  const gf = cat === 'gf' || cat === 'jam' || cat === 'compote' || (!has(r, /flour|wheat|bran|oat|rye|spelt|semolina|bread|dough|batch|barley/i) && cat !== 'dough' && cat !== 'bread');
  return { gf, flours: [...new Set(flours)], extras };
};

// "Stage 1 Culture: Yeast" / "Additional Ingredients - Butter" -> group + name
const GROUP = /^(Stage 1 Culture|Stage 2|Additional Ingredients|Optional Ingredients|Optional)\s*[:\-–]\s*/i;
const ing = (i) => {
  const m = i.name.match(GROUP);
  const name = m ? i.name.slice(m[0].length) : i.name;
  return { g: m ? t(m[1]) : null, n: t(name), q: i.qty, m: i.mark || null, en: name };
};

// Which printed notes block belongs to a recipe (audit: rye notes leaked onto the whole wheat loaves printed on p.33;
// the p.37 "Gluten and Wheat Free" note leaked onto the plain gluten free loaves).
const notesFor = (r, section) => {
  if (/previous page/.test(r.section || '')) return pageNotes[r.page - 1] || [];
  if (section === 'Gluten Free Bread') return pageNotes[36] || [];
  return pageNotes[r.page] || [];
};
const sectionOf = (r) => /previous page/.test(r.section || '') ? src.find((x) => x.name && x.page === r.page - 1).section : r.section;

let recipes = src.filter((r) => r.name).map((r) => {
  const cat = category(r.page);
  const section = sectionOf(r);
  // Tear & Share variants print no menu: they use the base Tear & Share dough (menu 19).
  const menu = r.menu ? String(r.menu).split(/,\s*/)[0] : /Tear & Share/.test(r.name) ? '19' : null;
  const ings = r.ingredients.map(ing);
  // Brioche / panettone butter marked * is added at the beep, not via the dispenser (manual p.15, p.22).
  if (menu === '13' || menu === '29') for (const i of ings) if (/additional butter/i.test(i.en) && i.m === '*') i.m = 'later';
  return {
    id: '',
    page: r.page,
    cat,
    name: t(r.name), en: r.name,
    section: section ? t(section) : null,
    menu, menu2: r.menu && String(r.menu).includes(',') ? String(r.menu).split(/,\s*/)[1] : null,
    crust: r.crust || null,
    time: r.time || null,
    timer: r.timer,
    sizes: r.sizes || [],
    ing: ings,
    notes: (r.notes || []).filter(keep).map(t),
    pageNotes: notesFor(r, section).filter(keep).map(t),
    ...tags(r, cat),
  };
});

// Ciabatta is printed as two tables (culture, then dough): show it as one recipe in two stages.
const c1 = recipes.find((r) => /^Ciabatta \(Stage 1/.test(r.en));
const c2 = recipes.find((r) => /^Ciabatta \(Stage 2/.test(r.en));
if (c1 && c2) {
  c1.ing.forEach((i) => (i.g = t('Stage 1 Culture')));
  c2.ing.forEach((i) => (i.g = t('Stage 2')));
  Object.assign(c1, { name: t('Ciabatta'), en: 'Ciabatta', menu2: c2.menu, time: c1.time + ' + ' + c2.time, timer: null,
    ing: [...c1.ing, ...c2.ing], notes: [...c1.notes, ...c2.notes, t('CIABATTA_TIMER')] });
  recipes = recipes.filter((r) => r !== c2);
}

// Fruity Spelt marks its fruit * (= raisin dispenser, p.14) but prints menu 15, which has no dispenser.
// Menu 16 (Speciality Raisin) is the same program with the dispenser, same section, same times.
const fs15 = recipes.find((r) => r.en === 'Fruity Spelt');
if (fs15) { fs15.menu = '16'; fs15.notes.unshift(t('FRUITY_SPELT_MENU')); }
// Rye and White Rolls: the manual's loaf note says "from 80" but this recipe's stage 2 water is 60 mL.
const rw = recipes.find((r) => r.en === 'Rye and White Rolls');
if (rw) rw.notes = rw.notes.map((n) => /מ-80 ל-110/.test(n) ? n + ' ' + t('RYE_ROLLS_WATER') : n);
recipes.forEach((r) => (r.source = null));
recipes.push(...extra.map((r) => ({ ...r, ...tags({ ingredients: r.ing.map((i) => ({ name: i.en })) }, r.cat), ...(r.gf != null ? { gf: r.gf } : {}) })));
recipes.forEach((r, i) => (r.id = String(i + 1)));
// Not sold in Israel (checked Dec 2026): UK brand bread mixes, and the flavoured loaves that are built on "one quantity of chosen mix".
// Dropped after ids are given, so ids (likes, links) stay the same.
const NOT_IN_ISRAEL = /^(Glutafin|Juvela|Doves Farm|Sainsbury's)/;
recipes = recipes.filter((r) => !(NOT_IN_ISRAEL.test(r.en) || (r.page === 36 && r.cat === 'gf')));

if (missing.size) {
  console.error('Missing Hebrew for ' + missing.size + ' strings:\n' + [...missing].join('\n'));
  process.exit(1);
}

const MENUS = Object.fromEntries(menus.map((m) => [m.n, { ...m, he: t('menu:' + m.en) }]));
// Quantities that are words, not "number unit" (e.g. "One batch", "1/2 jar"): ship their Hebrew.
const QTY_HE = {};
for (const r of recipes) for (const i of r.ing) for (const q of i.q) if (he[q] && he[q] !== q) QTY_HE[q] = he[q];
recipes.forEach((r) => (r.notes = [...new Set(r.notes)]));
fs.writeFileSync(__dirname + '/recipes.js',
  '// Generated by build.js from data/ — do not edit by hand.\n' +
  'const MENUS = ' + JSON.stringify(MENUS) + ';\n' +
  'const QTY_HE = ' + JSON.stringify(QTY_HE) + ';\n' +
  'const RECIPES = ' + JSON.stringify(recipes) + ';\n');
console.log(recipes.length + ' recipes written');
