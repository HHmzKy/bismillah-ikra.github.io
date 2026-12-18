// "PDF indir" bağlantıları GitHub Releases'e gider; GitHub her dosyanın indirme sayısını tutar.
// PDF'ler siteden de sunulmaya devam eder: görüntüleyici aynı adresten okur.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const releaseRoot = 'https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/';
const sha256 = data => createHash('sha256').update(data).digest('hex');
const slug = name => name.replace(/\.pdf$/i, '')
  .replace(/İ/g, 'I').replace(/ı/g, 'i').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();

export async function buildPdfAssets(root, staging, assetOutput) {
  const assets = [], links = {};
  // key: sitedeki dosya yolu (baştaki / olmadan, çözülmüş); version: dosya adındaki sürüm kodu.
  async function add(key, tag, label, version, keyed = false) {
    const source = join(staging, key);
    const name = `${label}-${version.slice(0, 8)}.pdf`;
    await mkdir(join(assetOutput, tag), { recursive: true });
    await copyFile(source, join(assetOutput, tag, name));
    const data = await readFile(source);
    if (assets.some(asset => asset.tag === tag && asset.name === name)) throw new Error(`Aynı PDF adı iki kez: ${tag}/${name}`);
    assets.push({ tag, name, sha256: sha256(data), size: data.length, keyed });
    links[key] = releaseRoot + tag + '/' + name;
  }

  const { files } = JSON.parse(await readFile(join(staging, 'dersler', 'files.json'), 'utf8'));
  for (const file of files) {
    const key = decodeURIComponent(file.url.slice(1));
    await add(key, 'pdf-ders-' + file.course, slug(file.name), file.version);
  }

  for (const name of (await readdir(join(staging, 'sinav-sorulari'))).filter(name => name.endsWith('.pdf')).sort()) {
    const key = 'sinav-sorulari/' + name;
    await add(key, 'pdf-soru', slug(name), sha256(await readFile(join(staging, key))));
  }

  // Chrome her derlemede farklı baytlar ürettiği için soru PDF'lerinin sürümü içerikten hesaplanır.
  // Sorular ve üretici aynı kaldıkça adres (ve indirme sayacı) değişmez.
  const work = await mkdtemp(join(tmpdir(), 'paylasim-pdf-keys-'));
  try {
    execFileSync(process.execPath, [join(root, 'tools/export-question-data.cjs'), work]);
    const courses = JSON.parse(await readFile(join(work, 'question-data.json'), 'utf8'));
    const generator = createHash('sha256');
    for (const tool of ['build-question-pdfs.mjs', 'question-docx.mjs', 'question-pdf-browser.mjs'])
      generator.update((await readFile(join(root, 'tools', tool), 'utf8')).replace(/\r\n/g, '\n'));
    const generatorHash = generator.digest('hex');
    for (const course of courses) {
      const key = createHash('sha256').update(generatorHash).update(JSON.stringify(course));
      for (const question of course.sets.flatMap(set => set.questions))
        if (question.sourceFull) key.update(String((await stat(join(staging, question.sourceFull))).size));
      await add(`soru-pdf/${course.id}.pdf`, 'pdf-soru', course.id, key.digest('hex'), true);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  const unlinked = (await readdir(join(staging, 'soru-pdf'))).filter(name => !links['soru-pdf/' + name]);
  if (unlinked.length) throw new Error('İndirme adresi olmayan soru PDF’si: ' + unlinked.join(', '));
  await writeFile(join(staging, 'pdf-downloads.js'), 'window.PDF_DOWNLOADS = ' + JSON.stringify(links) + ';\n');
  await writeFile(join(assetOutput, 'pdf-assets.json'), JSON.stringify(assets));
  console.log(`PDF indirme arşivi: ${assets.length} dosya.`);
}
