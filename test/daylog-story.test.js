import assert from 'node:assert/strict';
import test from 'node:test';
import { createStoryScenes } from '../public/js/daylog/story.js';
import { storyTiming } from '../public/js/daylog/story-config.js';

test('코스 스토리는 장소 순서, 미디어 혼합 순서와 이동 시간 범위를 유지한다', () => {
  const media = [
    { type: 'photo', url: '/first.webp' },
    { type: 'video', url: '/clip.mp4', from: 2, to: 5 },
    { type: 'photo', url: '/last.webp' },
  ];
  const scenes = createStoryScenes([
    { latitude: 37.55, longitude: 127, media },
    { latitude: 37.75, longitude: 127.5 },
  ]);
  assert.deepEqual(scenes.map(scene => scene.type), ['intro','arrival','photo','video','photo','travel','arrival','empty','outro']);
  assert.deepEqual(scenes.filter(scene => scene.media).map(scene => scene.media.item), media);
  assert.equal(scenes.find(scene => scene.type === 'travel').duration, storyTiming.travelMax);
});

test('항해 다시보기는 장소 소개 사진 대신 방문 사진을 사용하고 비활성 영상은 생략한다', () => {
  const stops = [{ image: '/owner.webp', images: ['/owner.webp'], photos: ['voyager-photo-id'] },
    { image: '/owner.webp', videos: ['/clip.mp4'] }];
  const scenes = createStoryScenes(stops, 'voyage', false);
  assert.deepEqual(scenes.filter(scene => scene.media).map(scene => scene.media.item), ['voyager-photo-id']);
  assert.equal(scenes.filter(scene => scene.type === 'empty').length, 1);
  assert.deepEqual(createStoryScenes([]).map(scene => scene.type), ['intro','outro']);
});

test('코스 스토리는 표지로 시작하고 사진이 없는 장소에서만 표지를 대신 보여준다', () => {
  const stops = [{ images: ['/stop.webp'] }, {}];
  const cover = '/course.webp';
  const course = createStoryScenes(stops, 'course', false, cover);
  assert.deepEqual(course.filter(scene => scene.media).map(scene => [scene.stopIndex, scene.media.item, Boolean(scene.media.cover)]),
    [[-1, cover, true], [0, '/stop.webp', false], [1, cover, true]]);
  assert.ok(createStoryScenes(stops, 'voyage', false, cover).every(scene => !scene.media));
});
