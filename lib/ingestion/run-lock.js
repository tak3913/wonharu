import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
}

export async function acquireIngestionLock(filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
  let handle;
  try { handle = await open(filePath, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    let holder;
    try { holder = JSON.parse(await readFile(filePath, 'utf8')); }
    catch { throw new Error('기존 수집 잠금 상태를 확인할 수 없습니다.'); }
    if (processAlive(holder.pid)) throw new Error('다른 수집 작업이 실행 중입니다.');
    await unlink(filePath);
    handle = await open(filePath, 'wx', 0o600);
  }
  try { await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })); }
  catch (error) { await handle.close(); await unlink(filePath); throw error; }
  return async () => { await handle.close(); await unlink(filePath); };
}
