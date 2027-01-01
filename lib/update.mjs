// Manual, opt-in update flow modeled on AirCastBrowser's version-lite.json:
// read version metadata -> user confirms -> download -> verify SHA-256 -> silent install.
// No startup update prompts and no forced updates.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseVer(v) {
  return String(v || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
}
export function compareVersions(a, b) {
  const x = parseVer(a), y = parseVer(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

function safeDownloadUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (
      u.hostname === 'github.com' ||
      u.hostname === 'objects.githubusercontent.com' ||
      u.hostname === 'release-assets.githubusercontent.com' ||
      u.hostname === 'api.github.com'
    );
  } catch (e) { return false; }
}

export async function checkUpdate(currentVersion, opts = {}) {
  const localPath = opts.versionFile || path.join(ROOT, 'version.json');
  let meta = null;
  let fromRemote = false;
  const remoteUrl = opts.updateUrl || '';
  if (remoteUrl && safeDownloadUrl(remoteUrl)) {
    try {
      const res = await fetch(remoteUrl, { headers: { 'User-Agent': 'tv-control-updater' }, signal: AbortSignal.timeout(8000) });
      if (res.ok) { meta = await res.json(); fromRemote = true; }
    } catch (e) { /* fall back to local metadata */ }
  }
  if (!meta) {
    try { meta = JSON.parse(fs.readFileSync(localPath, 'utf8')); } catch (e) { meta = null; }
  }
  const latest = meta?.versionName || meta?.version || null;
  const digest = meta?.sha256 || '';
  const downloadUrl = meta?.downloadUrl || '';
  const canInstall = Boolean(latest && downloadUrl && safeDownloadUrl(downloadUrl) && /^[a-f0-9]{64}$/i.test(digest) && compareVersions(latest, currentVersion) > 0);
  return {
    currentVersion,
    latestVersion: latest,
    updateAvailable: canInstall,
    downloadUrl,
    sha256: digest,
    releaseNotes: meta?.releaseNotes || '',
    updatedAt: meta?.updatedAt || '',
    source: fromRemote ? 'remote' : (meta ? 'local' : 'none')
  };
}

function runPs(script, args, timeoutMs = 180000) {
  return new Promise(resolve => {
    let child;
    try { child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { return resolve({ code: 1, out: e.message }); }
    let out = '';
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, timeoutMs);
    child.stdout.on('data', d => { out += d.toString(); });
    child.stderr.on('data', d => { out += d.toString(); });
    child.on('error', e => { clearTimeout(timer); resolve({ code: 1, out: e.message }); });
    child.on('close', code => { clearTimeout(timer); resolve({ code: code || 0, out: out.trim() }); });
  });
}

export async function applyUpdate(info, opts = {}) {
  const url = info?.downloadUrl || '';
  const digest = String(info?.sha256 || '').toLowerCase();
  if (!safeDownloadUrl(url)) throw new Error('INVALID_DOWNLOAD_URL');
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('MISSING_SHA256');
  const installDir = opts.installDir || ROOT;
  const updatesDir = path.join(installDir, 'updates');
  fs.mkdirSync(updatesDir, { recursive: true });
  const zipPath = path.join(updatesDir, 'tv-control.zip');
  const res = await fetch(url, { headers: { 'User-Agent': 'tv-control-updater' }, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error('DOWNLOAD_FAILED_' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  const actual = crypto.createHash('sha256').update(buf).digest('hex');
  if (actual !== digest) {
    throw new Error(`SHA256_MISMATCH expected=${digest.slice(0, 12)} actual=${actual.slice(0, 12)}`);
  }
  fs.writeFileSync(zipPath, buf);
  const script = path.join(ROOT, 'lib', 'ps', 'update.ps1');
  const r = await runPs(script, ['-ZipPath', zipPath, '-InstallDir', installDir, '-TaskName', opts.taskName || 'TVControl-API']);
  return { ok: r.code === 0, sha256: actual, bytes: buf.length, output: r.out };
}
