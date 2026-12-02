#!/usr/bin/env node
/**
 * ALPHA System - Build Preparation Script
 * ═══════════════════════════════════════════════════════
 *
 * 이 스크립트는 Electron 빌드 전에 실행하여
 * 모든 번들 리소스를 준비합니다.
 *
 * 포함 항목:
 *   1. Python 3.10.11 32-bit embeddable 다운로드 + 압축 해제
 *   2. pip 설치 + PyQt5, websockets 등 의존성 설치
 *   3. bridge_server.py 복사
 *   4. 키움 OpenAPI+ 설치파일 확인
 *   5. 아이콘 생성
 *
 * 사용법: node scripts/prepare-build.js
 * ═══════════════════════════════════════════════════════
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const https = require('https');
const http = require('http');

// ─── Config ───────────────────────────────────────────────────
const ROOT = path.join(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build-resources');
const PYTHON_DIR = path.join(BUILD_DIR, 'python-embed');
const BRIDGE_DIR = path.join(BUILD_DIR, 'bridge');
const INSTALLER_DIR = path.join(BUILD_DIR, 'installer');
const CONFIG_DIR = path.join(BUILD_DIR, 'config');

// Python 3.10.11 32-bit embeddable (required for Kiwoom 32-bit OCX)
const PYTHON_VERSION = '3.10.11';
const PYTHON_ZIP_URL = `https://www.python.org/ftp/python/${PYTHON_VERSION}/python-${PYTHON_VERSION}-embed-win32.zip`;
const PYTHON_ZIP_FILE = path.join(BUILD_DIR, 'python-embed.zip');

// pip bootstrap
const GET_PIP_URL = 'https://bootstrap.pypa.io/get-pip.py';
const GET_PIP_FILE = path.join(PYTHON_DIR, 'get-pip.py');

// Required Python packages
const PYTHON_PACKAGES = [
  'PyQt5==5.15.10',
  'websockets>=12.0',
];

// ─── Utilities ────────────────────────────────────────────────
function log(emoji, msg) {
  console.log(`  ${emoji} ${msg}`);
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    log('⬇️', `Downloading: ${url}`);
    const file = fs.createWriteStream(dest);
    const client = url.startsWith('https') ? https : http;

    client.get(url, (response) => {
      // Handle redirects
      if (response.statusCode === 301 || response.statusCode === 302) {
        file.close();
        fs.unlinkSync(dest);
        return downloadFile(response.headers.location, dest).then(resolve).catch(reject);
      }

      if (response.statusCode !== 200) {
        file.close();
        fs.unlinkSync(dest);
        return reject(new Error(`HTTP ${response.statusCode}`));
      }

      const totalBytes = parseInt(response.headers['content-length'] || '0', 10);
      let downloadedBytes = 0;

      response.on('data', (chunk) => {
        downloadedBytes += chunk.length;
        if (totalBytes > 0) {
          const pct = Math.round((downloadedBytes / totalBytes) * 100);
          process.stdout.write(`\r  ⬇️  ${pct}% (${(downloadedBytes / 1024 / 1024).toFixed(1)}MB)`);
        }
      });

      response.pipe(file);
      file.on('finish', () => {
        file.close();
        console.log('');
        log('✅', `Downloaded: ${path.basename(dest)} (${(downloadedBytes / 1024 / 1024).toFixed(1)}MB)`);
        resolve();
      });
    }).on('error', (err) => {
      file.close();
      if (fs.existsSync(dest)) fs.unlinkSync(dest);
      reject(err);
    });
  });
}

function exec(cmd, opts = {}) {
  log('🔧', cmd);
  try {
    return execSync(cmd, {
      stdio: opts.silent ? 'pipe' : 'inherit',
      cwd: opts.cwd || ROOT,
      ...opts,
    });
  } catch (err) {
    if (!opts.ignoreError) throw err;
    return null;
  }
}

// ─── Step 1: Setup directories ────────────────────────────────
async function setupDirectories() {
  log('📁', 'Creating build directories...');
  ensureDir(BUILD_DIR);
  ensureDir(PYTHON_DIR);
  ensureDir(BRIDGE_DIR);
  ensureDir(INSTALLER_DIR);
  ensureDir(CONFIG_DIR);
}

// ─── Step 2: Download & setup embedded Python ─────────────────
async function setupPython() {
  const pythonExe = path.join(PYTHON_DIR, 'python.exe');

  if (fs.existsSync(pythonExe)) {
    log('✅', 'Embedded Python already exists — skipping download');
    return;
  }

  // Download Python embeddable
  await downloadFile(PYTHON_ZIP_URL, PYTHON_ZIP_FILE);

  // Extract
  log('📦', 'Extracting Python...');
  exec(`powershell -Command "Expand-Archive -Force '${PYTHON_ZIP_FILE}' '${PYTHON_DIR}'"`, {
    ignoreError: true,
  });

  // On non-Windows (for CI), use unzip
  if (!fs.existsSync(pythonExe)) {
    exec(`unzip -o "${PYTHON_ZIP_FILE}" -d "${PYTHON_DIR}"`, { ignoreError: true });
  }

  if (!fs.existsSync(pythonExe)) {
    log('⚠️', 'Python extraction failed — manual setup required on Windows');
    log('📋', `Download from: ${PYTHON_ZIP_URL}`);
    log('📋', `Extract to: ${PYTHON_DIR}`);
    return;
  }

  // Enable pip: edit python310._pth to uncomment "import site"
  const pthFiles = fs.readdirSync(PYTHON_DIR).filter(f => f.endsWith('._pth'));
  for (const pthFile of pthFiles) {
    const pthPath = path.join(PYTHON_DIR, pthFile);
    let content = fs.readFileSync(pthPath, 'utf-8');
    content = content.replace('#import site', 'import site');
    // Add Lib/site-packages to path
    if (!content.includes('Lib/site-packages')) {
      content += '\nLib/site-packages\n';
    }
    fs.writeFileSync(pthPath, content);
    log('✅', `Updated ${pthFile} (enabled site-packages)`);
  }

  // Install pip
  await downloadFile(GET_PIP_URL, GET_PIP_FILE);
  exec(`"${pythonExe}" "${GET_PIP_FILE}" --no-warn-script-location`, { cwd: PYTHON_DIR });

  // Install required packages
  log('📦', 'Installing Python packages...');
  const pipExe = path.join(PYTHON_DIR, 'Scripts', 'pip.exe');
  const pipCmd = fs.existsSync(pipExe) ? `"${pipExe}"` : `"${pythonExe}" -m pip`;

  for (const pkg of PYTHON_PACKAGES) {
    exec(`${pipCmd} install ${pkg} --no-warn-script-location --target "${path.join(PYTHON_DIR, 'Lib', 'site-packages')}"`, {
      ignoreError: true,
    });
  }

  // Cleanup
  if (fs.existsSync(GET_PIP_FILE)) fs.unlinkSync(GET_PIP_FILE);
  if (fs.existsSync(PYTHON_ZIP_FILE)) fs.unlinkSync(PYTHON_ZIP_FILE);

  log('✅', 'Python environment ready');
}

// ─── Step 3: Copy bridge server ───────────────────────────────
async function setupBridge() {
  const srcBridge = path.join(ROOT, 'broker_bridge', 'bridge_server.py');
  const destBridge = path.join(BRIDGE_DIR, 'bridge_server.py');

  if (fs.existsSync(srcBridge)) {
    fs.copyFileSync(srcBridge, destBridge);
    log('✅', 'Bridge server copied');
  } else {
    log('⚠️', 'bridge_server.py not found — skipping');
  }
}

// ─── Step 4: Check Kiwoom OpenAPI installer ───────────────────
async function checkKiwoomInstaller() {
  const kiwoomSetup = path.join(INSTALLER_DIR, 'OpenAPISetup.exe');

  if (fs.existsSync(kiwoomSetup)) {
    const stats = fs.statSync(kiwoomSetup);
    log('✅', `Kiwoom OpenAPI installer found (${(stats.size / 1024 / 1024).toFixed(1)}MB)`);
  } else {
    log('⚠️', '═══════════════════════════════════════════════════════');
    log('⚠️', '  키움 OpenAPI+ 설치파일이 없습니다!');
    log('⚠️', '');
    log('⚠️', '  다음 경로에 설치파일을 복사해주세요:');
    log('⚠️', `  ${kiwoomSetup}`);
    log('⚠️', '');
    log('⚠️', '  다운로드: https://www.kiwoom.com');
    log('⚠️', '  경로: 트레이딩 → Open API+ → 다운로드');
    log('⚠️', '═══════════════════════════════════════════════════════');

    // Create a placeholder README
    fs.writeFileSync(
      path.join(INSTALLER_DIR, 'README.txt'),
      '키움 OpenAPI+ 설치파일(OpenAPISetup.exe)을\n이 디렉토리에 복사해주세요.\n\n다운로드: https://www.kiwoom.com → 트레이딩 → Open API+\n'
    );
  }
}

// ─── Step 5: Create default config ───────────────────────────
async function createDefaultConfig() {
  const configFile = path.join(CONFIG_DIR, 'alpha.json');
  const config = {
    version: require(path.join(ROOT, 'package.json')).version,
    broker: 'kiwoom',
    bridge: {
      host: '127.0.0.1',
      port: 5000,
      ws_port: 5001,
      auto_start: true,
    },
    server: {
      url: 'https://alpha-system-backend.onrender.com',
    },
    python: {
      path: 'python-embed/python.exe',
    },
  };

  fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
  log('✅', 'Default config created');
}

// ─── Step 6: Generate icons ──────────────────────────────────
async function generateIcons() {
  const iconScript = path.join(ROOT, 'electron', 'assets', 'generate-icons.js');
  if (fs.existsSync(iconScript)) {
    exec(`node "${iconScript}"`, { ignoreError: true });
  }
}

// ─── Main ─────────────────────────────────────────────────────
async function main() {
  console.log('');
  console.log('  ═══════════════════════════════════════════════');
  console.log('  α ALPHA System - Build Preparation');
  console.log('  ═══════════════════════════════════════════════');
  console.log('');

  await setupDirectories();
  console.log('');

  await setupPython();
  console.log('');

  await setupBridge();
  console.log('');

  await checkKiwoomInstaller();
  console.log('');

  await createDefaultConfig();
  console.log('');

  await generateIcons();
  console.log('');

  // Summary
  console.log('  ═══════════════════════════════════════════════');
  console.log('  ✅ Build preparation complete!');
  console.log('  ═══════════════════════════════════════════════');
  console.log('');
  console.log('  build-resources/');

  const tree = [
    ['python-embed/', PYTHON_DIR],
    ['bridge/', BRIDGE_DIR],
    ['installer/', INSTALLER_DIR],
    ['config/', CONFIG_DIR],
  ];

  for (const [label, dir] of tree) {
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).length;
      console.log(`    ├── ${label} (${files} files)`);
    }
  }

  console.log('');
  console.log('  Next steps:');
  console.log('    1. Place OpenAPISetup.exe in build-resources/installer/');
  console.log('    2. Run: npm run build:win');
  console.log('');
}

main().catch((err) => {
  console.error('');
  console.error(`  ❌ Build preparation failed: ${err.message}`);
  console.error('');
  process.exit(1);
});
