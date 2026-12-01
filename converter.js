const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const dir = 'imagens';

(async () => {
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(jpe?g|png)$/i.test(f)) continue;
    await sharp(path.join(dir, f))
      .resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toFile(path.join(dir, f.replace(/\.\w+$/, '.webp')));
    console.log('convertida:', f);
  }
})();