import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const template = JSON.parse(await readFile(new URL('../data/courses/courses.json', import.meta.url), 'utf8')).courses;
async function serve(fn, env = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sailro-share-'));
  const file = path.join(dir, 'courses.json');
  await writeFile(file, JSON.stringify({ courses: [{ ...structuredClone(template[0]), slug: 'share-check', published: true, validUntil: '2099-12-31' }] }));
  const previous = { SAILRO_COURSES_FILE: process.env.SAILRO_COURSES_FILE, ...Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]])) };
  Object.assign(process.env, { SAILRO_COURSES_FILE: file, ...env });
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  try { await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { server.close(); for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
}
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

test('공유 링크(?ref=share&sid=)는 로그인 없이 열리고, 서버 HTML에 코스별 OG 제목·설명·이미지가 들어 있다', async () => {
  await serve(async base => {
    const response = await fetch(base + '/courses/share-check?ref=share&sid=abc12345');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal(meta(html, 'property', 'og:title'), '예시) 성수 플리마켓 데이트 | SAIL로');
    assert.match(meta(html, 'property', 'og:description'), /^12:00 점심\(예시 파스타집\) → 13:30 플리마켓\(예시 성수 주말 플리마켓\) → 16:00 카페\(예시 서울숲 카페\) · 총 4시간 · 1인 약 3.2만원/);
    // 예시 코스 사진은 WebP라 카카오 미리보기용으로 브랜드 JPG를 쓴다. JPG 사진을 넣으면 그 사진이 쓰인다.
    assert.equal(meta(html, 'property', 'og:image'), 'https://sailro.vercel.app/assets/brand/share.jpg');
    assert.match(html, /<link rel="canonical" href="https:\/\/sailro\.vercel\.app\/courses\/share-check">/, '공유 파라미터는 canonical에서 뺀다');
    assert.doesNotMatch(html, /href="\/trip\/share-check"/);
    assert.match(html, /이 항로는 미리보기와 일정 저장을 지원해요/);
    assert.match(html, /<h1>예시\) 성수 플리마켓 데이트<\/h1>/, '자바스크립트 없이도 본문이 있다');
  });
});

test('카카오 JavaScript 키를 코스 화면에 전달하고(설정 파일 또는 환경변수), SDK를 못 쓰면 링크 복사로 대체한다', async () => {
  await serve(async base => assert.match(await (await fetch(base + '/courses/share-check')).text(), /data-kakao-key="6cdc94263a0bb6d2127ce99ad20ac360"/));
  await serve(async base => assert.match(await (await fetch(base + '/courses/share-check')).text(), /data-kakao-key="0123456789abcdef0123456789abcdef"/), { SAILRO_KAKAO_JS_KEY: '0123456789abcdef0123456789abcdef' });
  const client = await readFile(new URL('../public/js/sailro/course.js', import.meta.url), 'utf8');
  assert.match(client, /Kakao\.Share\.sendDefault|kakao\.Share\.sendDefault/);
  assert.match(client, /navigator\.clipboard\.writeText/);
  assert.match(client, /ref=share&sid=/);
});

test('출발하기 화면은 장소 체크리스트와 사진 1장(선택)을 주고, 위치 정보를 요청하지 않는다', async () => {
  await serve(async base => {
    const response = await fetch(base + '/trip/share-check');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal((html.match(/data-check="/g) || []).length, 3);
    assert.equal((html.match(/type="file" accept="image\/\*"/g) || []).length, 3);
    assert.match(html, /data-trip-complete/);
    assert.match(html, /이미 진행 중인 코스가 있어요/);
    assert.match(html, /이어서 진행하기/);
    assert.equal((await fetch(base + '/trip/unknown')).status, 404);
  });
  for (const file of await readdir(new URL('../public/js/sailro/', import.meta.url))) {
    const source = await readFile(new URL(`../public/js/sailro/${file}`, import.meta.url), 'utf8');
    assert.ok(!/geolocation|getCurrentPosition|watchPosition/.test(source), file);
  }
});
