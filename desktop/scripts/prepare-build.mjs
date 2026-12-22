import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const desktopDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(desktopDir, '..');
const appDir = path.join(desktopDir, 'app');

const modeIdx = process.argv.indexOf('--mode');
const mode = modeIdx !== -1 ? process.argv[modeIdx + 1] : 'full';
if (mode !== 'full' && mode !== 'demo') {
  console.error(`Invalid --mode "${mode}". Use "full" or "demo".`);
  process.exit(1);
}

fs.rmSync(appDir, { recursive: true, force: true });
fs.mkdirSync(appDir, { recursive: true });

const srcHtml = path.join(repoRoot, 'CorporateDungeon_Prototype.html');
const dstHtml = path.join(appDir, 'CorporateDungeon_Prototype.html');
fs.copyFileSync(srcHtml, dstHtml);

const srcAssets = path.join(repoRoot, 'assets');
const dstAssets = path.join(appDir, 'assets');
fs.cpSync(srcAssets, dstAssets, { recursive: true });

const buildConfig = {
  mode,
  preparedAt: new Date().toISOString(),
  source: 'CorporateDungeon_Prototype.html',
};
fs.writeFileSync(
  path.join(appDir, 'build-config.json'),
  JSON.stringify(buildConfig, null, 2) + '\n',
  'utf8'
);

console.log(`Prepared desktop/app (${mode}) from CorporateDungeon_Prototype.html + assets/`);
