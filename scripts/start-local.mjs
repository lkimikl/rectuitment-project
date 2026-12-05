import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const host = '127.0.0.1';
const port = Number(process.env.WEB_PORT ?? 8080);
if (!Number.isInteger(port) || port < 1024 || port > 65532) {
  throw new Error('WEB_PORT должен быть целым числом от 1024 до 65532');
}
const processes = [
  ['resumes', port + 1], ['vacancies', port + 2], ['applications', port + 3], ['gateway', port]
];
const settings = {
  ...process.env,
  HOST: host,
  MONGO_URI: process.env.MONGO_URI ?? 'mongodb://127.0.0.1:27017',
  INTERNAL_TOKEN: randomBytes(32).toString('hex'),
  SESSION_SECRET: randomBytes(32).toString('hex'),
  DEMO_PASSWORD: process.env.DEMO_PASSWORD ?? 'recruit-demo'
};
for (const [service, servicePort] of processes) {
  settings[service.toUpperCase() + '_URL'] = `http://${host}:${servicePort}`;
}

const children = [];
let stopping = false;
function shutdown(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children.reverse()) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

for (const [role, servicePort] of processes) {
  if (stopping) break;
  const child = spawn(process.execPath, ['src/main.ts'], {
    env: { ...settings, ROLE: role, PORT: String(servicePort) },
    stdio: 'inherit',
    windowsHide: true
  });
  children.push(child);
  child.on('error', error => {
    console.error(`${role}: ${error.message}`);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (!stopping) console.error(`${role} завершился: ${code ?? signal}`);
    shutdown(1);
  });

  const endpoint = `http://${host}:${servicePort}/healthz`;
  let ready = false;
  for (let attempt = 0; attempt < 30 && !stopping; attempt++) {
    try {
      ready = (await fetch(endpoint, { signal: AbortSignal.timeout(1000) })).ok;
      if (ready) break;
    } catch {}
    await sleep(200);
  }
  if (!ready && !stopping) {
    console.error(`${role}: служба не прошла проверку готовности`);
    shutdown(1);
  }
}
if (!stopping) console.log(`Откройте http://${host}:${port}. Для остановки нажмите Ctrl+C.`);
