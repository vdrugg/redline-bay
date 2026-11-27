import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const OWNER = 'vdrugg';
const REPO = 'redline-bay';

function ghJson(args, inputJson = null) {
  const opts = {
    cwd: rootDir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  };
  if (inputJson !== null) {
    opts.input = JSON.stringify(inputJson);
  }
  const out = execFileSync('gh', args, opts);
  return out.trim() ? JSON.parse(out) : null;
}

function collectRepoFiles(dir, relPrefix = '') {
  const skipDirs = new Set([
    'node_modules',
    'dist-web',
    'dist-electron',
    'release',
    '.git',
  ]);
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const ent of entries) {
    if (skipDirs.has(ent.name)) continue;
    if (ent.name.startsWith('_capture_runner')) continue;
    const abs = path.join(dir, ent.name);
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      results.push(...collectRepoFiles(abs, rel));
    } else if (ent.isFile()) {
      results.push({ abs, rel });
    }
  }
  return results;
}

async function main() {
  console.log(`Checking repository ${OWNER}/${REPO}...`);
  let repoInfo = null;
  try {
    repoInfo = ghJson(['api', `repos/${OWNER}/${REPO}`]);
    console.log('Repo already exists:', repoInfo.html_url);
  } catch {
    console.log('Creating public repository with auto_init...');
    repoInfo = ghJson(
      ['api', '-X', 'POST', 'user/repos', '--input', '-'],
      {
        name: REPO,
        description:
          'REDLINE BAY — Тактический 3D Extraction-шутер с прокачкой базы, взломом сейфов и кооперативом по локальной сети (Three.js WebGL2 + Electron)',
        private: false,
        auto_init: true,
        has_issues: true,
      }
    );
    // Give GitHub 2s to finalize initial commit ref
    await new Promise((r) => setTimeout(r, 2000));
  }

  // Set topics
  try {
    ghJson(
      ['api', '-X', 'PUT', `repos/${OWNER}/${REPO}/topics`, '--input', '-'],
      {
        names: [
          'game',
          'extraction-shooter',
          'threejs',
          'webgl2',
          'electron',
          'typescript',
          'lan-multiplayer',
          'coop-game',
        ],
      }
    );
  } catch {}

  const branchRef = ghJson(['api', `repos/${OWNER}/${REPO}/git/ref/heads/main`]);
  const parentCommitSha = branchRef.object.sha;

  const files = collectRepoFiles(rootDir);
  console.log(`Uploading ${files.length} files to ${OWNER}/${REPO}...`);

  const treeEntries = [];
  for (const f of files) {
    const raw = fs.readFileSync(f.abs);
    const blob = ghJson(
      ['api', '-X', 'POST', `repos/${OWNER}/${REPO}/git/blobs`, '--input', '-'],
      {
        content: raw.toString('base64'),
        encoding: 'base64',
      }
    );
    treeEntries.push({
      path: f.rel,
      mode: '100644',
      type: 'blob',
      sha: blob.sha,
    });
    process.stdout.write('.');
  }
  console.log('\nCreating Git tree & commit...');

  const newTree = ghJson(
    ['api', '-X', 'POST', `repos/${OWNER}/${REPO}/git/trees`, '--input', '-'],
    { tree: treeEntries }
  );

  const newCommit = ghJson(
    ['api', '-X', 'POST', `repos/${OWNER}/${REPO}/git/commits`, '--input', '-'],
    {
      message: 'Release v1.0.0 — REDLINE BAY (3D Extraction Shooter & LAN Co-op Hideout)',
      tree: newTree.sha,
      parents: [parentCommitSha],
    }
  );

  ghJson(
    ['api', '-X', 'PATCH', `repos/${OWNER}/${REPO}/git/refs/heads/main`, '--input', '-'],
    {
      sha: newCommit.sha,
      force: true,
    }
  );

  console.log(`Pushed commit ${newCommit.sha.slice(0, 7)} to https://github.com/${OWNER}/${REPO}`);

  // Upload Portable .exe Release if built
  const exePath = path.join(rootDir, 'release', 'REDLINE-BAY-1.0.0-portable.exe');
  if (fs.existsSync(exePath)) {
    console.log('Creating GitHub Release v1.0.0 with portable .exe...');
    try {
      execFileSync(
        'gh',
        [
          'release',
          'create',
          'v1.0.0',
          exePath,
          '--repo',
          `${OWNER}/${REPO}`,
          '--title',
          'REDLINE BAY v1.0.0 (Windows Portable .exe)',
          '--notes',
          'Готовая портативная сборка **REDLINE BAY** для Windows x64 (`REDLINE-BAY-1.0.0-portable.exe`).\n\n- Скачайте `.exe` и запустите — откроется лаунчер с проверкой вашего локального Wi-Fi / Hotspot IP и выбором пресета графики (`Минимальные` / `Средние` / `Высокие` / `Ультра`).\n- Для игры вдвоём подключитесь к одной сети Wi-Fi или точке доступа с телефона.',
        ],
        { cwd: rootDir, stdio: 'inherit' }
      );
    } catch {
      console.log('Release v1.0.0 already exists, uploading asset with --clobber...');
      execFileSync(
        'gh',
        ['release', 'upload', 'v1.0.0', exePath, '--repo', `${OWNER}/${REPO}`, '--clobber'],
        { cwd: rootDir, stdio: 'inherit' }
      );
    }
  }
}

main().catch((err) => {
  console.error('Publish error:', err);
  process.exit(1);
});
