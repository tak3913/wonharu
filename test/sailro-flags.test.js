import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { blockedFlag, flags, offList, parseFlagOverrides } from '../lib/sailro-flags.js';

test('기본 설정은 코스 제작, 나의 배, 도감, 커뮤니티와 행사 탐색을 연다', () => {
  const current = flags({});
  assert.equal(current.validationHome, true);
  assert.equal(current.storyPreview, true, '숏츠형 코스 보기(SAIL Story)는 핵심 기능이라 켠다');
  for (const name of ['community', 'shipyard', 'achievements', 'createCourse', 'social', 'eventSearch']) assert.equal(current[name], true, name);
  assert.equal(offList({}), '');
});

test('SAILRO_FLAGS 환경변수로 기능을 다시 켤 수 있다', () => {
  assert.deepEqual(parseFlagOverrides('community:on, shipyard=1,unknown:on,social:off'), { community: true, shipyard: true, social: false });
  assert.equal(flags({ SAILRO_FLAGS: 'community:on' }).community, true);
  assert.equal(blockedFlag('/community', { SAILRO_FLAGS: 'community:on' }), null);
});

test('꺼진 기능의 주소는 막고, 켜진 기능과 핵심 화면은 통과시킨다', () => {
  for (const [path, flag] of [['/community', 'community'], ['/journals/abc', 'community'], ['/explorers/x', 'community'], ['/shipyard', 'shipyard'],
    ['/collection', 'achievements'], ['/create-course', 'createCourse'], ['/notifications', 'social'], ['/explore', 'eventSearch'], ['/explore.html', 'eventSearch']]) assert.equal(blockedFlag(path, { SAILRO_FLAGS: flag + ':off' }), flag, path);
  for (const path of ['/', '/discover', '/courses/abc', '/calendar', '/my-log', '/events', '/settings', '/explorer']) assert.equal(blockedFlag(path, {}), null, path);
});

test('플래그를 끄면 메뉴에서 사라지고 직접 접속은 홈으로, 켜면 원래대로 돌아온다', async () => {
  const previous = process.env.SAILRO_FLAGS;
  const { default: app } = await import('../server.js');
  const server = app.listen(0); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    process.env.SAILRO_FLAGS = 'community:off,shipyard:off,achievements:off,createCourse:off,social:off,eventSearch:off';
    for (const path of ['/community', '/shipyard', '/collection', '/create-course', '/explore']) {
      const response = await fetch(base + path, { redirect: 'manual' });
      assert.equal(response.status, 302, path);
      assert.equal(response.headers.get('location'), '/');
    }
    const home = await (await fetch(base + '/discover')).text();
    assert.match(home, /data-off="[^"]*community[^"]*"/);
    assert.ok(!/class="desktop-nav"[^]*?href="\/community"[^]*?<\/nav>/.test(home.slice(home.indexOf('desktop-nav'), home.indexOf('</nav>', home.indexOf('desktop-nav')))), '데스크톱 메뉴에 항해일지가 없다');
    assert.ok(!home.includes('href="/explore"'), '하단 공연·전시 검색 링크가 없다');
    assert.match(await (await fetch(base + '/css/sailro.css')).text(), /data-off~="community"\] a\[href\^="\/community"\]/);

    delete process.env.SAILRO_FLAGS;
    for (const path of ['/community', '/shipyard', '/collection', '/create-course', '/explore']) assert.equal((await fetch(base + path, { redirect: 'manual' })).status, 200, path);
    const restored = await (await fetch(base + '/discover')).text();
    assert.match(restored, /data-off=""/);
    assert.match(restored, /href="\/community"/);
    for (const menu of ['desktop-nav', 'mobile-nav']) {
      const nav = restored.match(new RegExp(`<nav class="${menu}"[^>]*>(.*?)</nav>`));
      assert.match(nav[1], /href="\/explore"[^]*?행사/);
    }
  } finally {
    if (previous === undefined) delete process.env.SAILRO_FLAGS; else process.env.SAILRO_FLAGS = previous;
    server.close();
  }
});
