import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { acquireIngestionLock } from '../lib/ingestion/run-lock.js';

test('동시 수집을 막고 중단된 프로세스의 잠금은 복구한다', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'duck-ingestion-lock-'));
  const file = path.join(dir, 'ingestion.lock');
  try {
    const release = await acquireIngestionLock(file);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).pid, process.pid);
    await assert.rejects(acquireIngestionLock(file), /다른 수집 작업/);
    await release();
    await writeFile(file, JSON.stringify({ pid: 2147483647 }));
    const recovered = await acquireIngestionLock(file);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).pid, process.pid);
    await recovered();
  } finally { await rm(dir, { recursive: true, force: true }); }
});
