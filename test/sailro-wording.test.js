import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';

const metaphor = /항해|항로|출항|(?<![가-힣])배(?![가-힣])|나의 배/;
const navTexts = html => {
  const parts = [];
  for (const pattern of [/<nav class="desktop-nav"[^]*?<\/nav>/, /<nav class="mobile-nav"[^]*?<\/nav>/, /<div class="profile-dropdown"[^]*?<\/div><\/div>/, /<nav aria-label="하단 메뉴">[^]*?<\/nav>/, /<dialog id="existing-voyage"[^]*?<\/dialog>/]) {
    const block = html.match(pattern)?.[0] || '';
    // 숨김 플래그가 꺼진 기능의 링크(/shipyard 등)는 CSS로 감춰지므로 검사에서 뺀다.
    parts.push(block.replace(/<a[^>]+href="\/(shipyard|community|collection|create-course)[^"]*"[^>]*>[^]*?<\/a>/g, ''));
  }
  return parts.join('\n').replace(/<[^>]+>/g, ' ');
};

test('내비게이션·프로필 메뉴·하단 메뉴·진행 중 대화상자에 항해 비유어가 없다(로고 제외)', async () => {
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  try {
    for (const path of ['/sailro', '/discover', '/plans']) {
      const html = await (await fetch(`http://127.0.0.1:${server.address().port}${path}`)).text();
      const text = navTexts(html);
      assert.ok(!metaphor.test(text), `${path}: ${text.match(metaphor)?.[0]}`);
      for (const label of ['홈', '코스 찾기', '내 일정', '내 정보', '이어서 진행하기']) assert.ok(text.includes(label), `${path}: ${label}`);
    }
  } finally { server.close(); }
});

test('주요 버튼 문구가 평범한 말로 바뀌었다', async () => {
  const app = await readFile(new URL('../public/js/daylog/app.js', import.meta.url), 'utf8');
  for (const old of ['이어서 항해하기', '>항해 시작<', '이 코스로 출항하기', "'코스 탐험'", '>코스 탐험<']) assert.ok(!app.includes(old), old);
  for (const label of ['이어서 진행하기', '출발하기', '코스 찾기']) assert.ok(app.includes(label), label);
});
