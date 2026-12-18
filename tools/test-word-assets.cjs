const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const directory = '.word-release-assets';
const assets = JSON.parse(fs.readFileSync(path.join(directory, 'assets.json'), 'utf8'));
const records = JSON.parse(fs.readFileSync('dist/dersler/files.json', 'utf8')).files.filter(file => file.wordUrl);
const links = new Map();
for (const asset of assets) {
  const file = fs.readFileSync(path.join(directory, asset.tag, asset.name));
  assert.equal(file.length, asset.size, asset.name);
  assert.equal(createHash('sha256').update(file).digest('hex'), asset.sha256, asset.name);
  assert.equal(file.readUInt32LE(0), 0x04034b50, asset.name);
  links.set(`https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/${asset.tag}/${encodeURIComponent(asset.name)}`, true);
}
assert.equal(assets.length, records.length, 'Every Word record must have a release asset');
for (const record of records) assert.ok(links.has(record.wordUrl), record.name);
console.log(`Word arşivi: ${records.length} dosya ve indirme bağlantısı doğrulandı.`);

// PDF indirmeleri: her ders, sınav ve soru PDF'sinin bir release dosyası olmalı.
const pdfAssets = JSON.parse(fs.readFileSync(path.join(directory, 'pdf-assets.json'), 'utf8'));
const window = {};
new Function('window', fs.readFileSync('dist/pdf-downloads.js', 'utf8'))(window);
const byUrl = new Map();
for (const asset of pdfAssets) {
  const file = fs.readFileSync(path.join(directory, asset.tag, asset.name));
  assert.equal(file.length, asset.size, asset.name);
  assert.equal(createHash('sha256').update(file).digest('hex'), asset.sha256, asset.name);
  assert.equal(file.subarray(0, 5).toString(), '%PDF-', asset.name);
  assert.match(asset.name, /^[a-z0-9-]+-[a-f0-9]{8}\.pdf$/);
  byUrl.set(`https://github.com/bismillah-ikra/bismillah-ikra.github.io/releases/download/${asset.tag}/${asset.name}`, asset);
}
const lessonPdfs = JSON.parse(fs.readFileSync('dist/dersler/files.json', 'utf8')).files.map(file => decodeURIComponent(file.url.slice(1)));
const otherPdfs = ['soru-pdf', 'sinav-sorulari'].flatMap(folder => fs.readdirSync(path.join('dist', folder)).filter(name => name.endsWith('.pdf')).map(name => folder + '/' + name));
for (const key of [...lessonPdfs, ...otherPdfs]) {
  const asset = byUrl.get(window.PDF_DOWNLOADS[key]);
  assert.ok(asset, 'PDF indirme adresi yok: ' + key);
  assert.equal(asset.sha256, createHash('sha256').update(fs.readFileSync(path.join('dist', key))).digest('hex'), key);
}
assert.equal(pdfAssets.length, lessonPdfs.length + otherPdfs.length);
console.log(`PDF arşivi: ${pdfAssets.length} indirme bağlantısı doğrulandı.`);
