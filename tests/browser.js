// Hilfe für die Browsertests: startet einen unsichtbaren Chromium und steuert ihn. Kein eigener Test.
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const find = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { const r = find(p); if (r) return r; } else if (/^(chrome-)?headless[-_]shell$/.test(f.name)) return p; } return null; };
exports.open = async function (port) {
  const exe = process.env.CHROME || find(root);
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-test-'));
  const pr = spawn(exe, ['--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--allow-file-access-from-files', 'about:blank'], { stdio: 'ignore' });
  let t; for (let i = 0; i < 60 && !t; i++) { await new Promise(r => setTimeout(r, 150)); try { t = (await (await fetch('http://127.0.0.1:' + port + '/json')).json()).find(x => x.type === 'page'); } catch (e) {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { wait.get(m.id)(m); wait.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  await send('Page.enable');
  return { send, sleep: ms => new Promise(r => setTimeout(r, ms)), close: () => { pr.kill('SIGKILL'); try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {} },
    size: (w, h, s) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: s, mobile: false }),
    ev: async x => { const r = (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result; return r.exceptionDetails ? 'FEHLER ' + JSON.stringify(r.exceptionDetails).slice(0, 400) : r.result.value; },
    shot: async (f, q) => exports.save(f, Buffer.from((await send('Page.captureScreenshot', q ? { format: 'jpeg', quality: q } : { format: 'png' })).result.data, 'base64')) };
};
// Bilder landen in tests/bilder (nicht im Repo)
exports.save = function (f, data) { const d = path.join(__dirname, 'bilder'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, f), data); };
