import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const srcDist = path.join(rootDir, 'node_modules', '@coderline', 'alphatab', 'dist');
const destDir = path.join(rootDir, 'public', 'alphatab');

if (fs.existsSync(srcDist)) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const folder of ['font', 'soundfont']) {
    const from = path.join(srcDist, folder);
    const to = path.join(destDir, folder);
    if (fs.existsSync(from)) {
      fs.cpSync(from, to, { recursive: true });
    }
  }
  // Copy main worker/script bundle if needed by AlphaTab web worker
  for (const file of fs.readdirSync(srcDist)) {
    if (file.startsWith('alphaTab') && (file.endsWith('.js') || file.endsWith('.mjs'))) {
      fs.copyFileSync(path.join(srcDist, file), path.join(destDir, file));
    }
  }
}
