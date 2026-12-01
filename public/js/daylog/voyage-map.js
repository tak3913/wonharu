import { boatSvg } from './boat-art.js';
const asset = name => '/assets/daylog/' + name;
export const boatImage = (design, equipment) => equipment && Object.keys(equipment).length ? boatSvg(design,equipment) : `<img class="personal-boat ${design === 'white' ? 'white-boat' : ''}" src="${asset('personal-boat.svg')}" alt="">`;

export function voyageMap(stops, boat, selected, previous, destination) {
  const rows = Math.ceil(stops.length / 4);
  const points = stops.map((_, index) => {
    const row = Math.floor(index / 4), column = index % 4;
    const width = Math.min(stops.length, 4);
    const x = row % 2 ? width - 1 - column : column;
    return [width === 1 ? 200 : 61 + x * 278 / (width - 1), 79 + row * 64 + (column % 2 ? 9 : -7)];
  });
  const height = Math.max(164, 120 + (rows - 1) * 66);
  const coordinates = position => points[position - 1] || [28, 80];
  const active = destination ?? (stops.find(stop => stop.status === 'pending')?.position ?? stops.length);
  const [x, y] = coordinates(active), [fromX, fromY] = coordinates(previous ?? active);
  const segments = points.slice(1).map((point, index) => {
    const [x1, y1] = points[index], [x2, y2] = point;
    const done = stops[index].status !== 'pending' && stops[index + 1].status !== 'pending';
    const bend = x1 === x2 ? 18 : 0;
    return `<path d="M${x1} ${y1} Q${(x1 + x2) / 2 + bend} ${(y1 + y2) / 2 + 17} ${x2} ${y2}" class="${done ? 'segment-done' : ''}"/>`;
  }).join('');
  return { active, html: `<figure class="voyage-chart"><div class="voyage-chart-art"><svg viewBox="0 0 400 ${height}" aria-hidden="true">
    <image href="${asset('wave-pattern.svg')}" width="400" height="${height}" preserveAspectRatio="xMidYMid slice" opacity=".42"/>
    <image href="${asset('compass.svg')}" x="352" y="13" width="32" height="32"/>
    <g class="voyage-segments">${segments}</g>
    ${stops.map((stop, index) => { const [px,py] = points[index]; return `<g class="voyage-pin ${stop.status} ${selected === stop.position ? 'selected' : ''}">
      <circle cx="${px}" cy="${py}" r="14"/><text x="${px}" y="${py + 4}">${stop.status === 'skipped' ? '–' : stop.position}</text>
      ${stop.status === 'visited' ? `<image href="${asset('stamp.svg')}" x="${px + 9}" y="${py - 22}" width="20" height="20"/>` : ''}</g>`; }).join('')}
    </svg><div class="voyage-boat-marker ${x !== fromX || y !== fromY ? 'sailing' : ''}" data-route-points="${points.map(([px,py]) => [px/4,(py-21)/height*100].join(',')).join(' ')}" style="--x:${x/4}%;--y:${(y-21)/height*100}%;--from-x:${fromX/4}%;--from-y:${(fromY-21)/height*100}%">${boatImage(boat.design,boat.equipment)}</div></div>
    <figcaption>코스 순서와 장소별 방문 기록을 표시한 항로예요.</figcaption></figure>` };
}

export function replayVoyageMap(control) {
  const section = control.closest('section');
  const marker = section.querySelector('.voyage-boat-marker');
  const status = section.querySelector('[data-replay-status]');
  for (const animation of marker.getAnimations()) animation.cancel();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    status.textContent = '코스 순서는 지도 번호를 따라 확인할 수 있어요.';
    return;
  }
  const frames = marker.dataset.routePoints.split(' ').map(point => {
    const [x,y] = point.split(',');
    return { transform: `translate(${x}%, ${y}%)` };
  });
  status.textContent = '코스 순서대로 항해를 재생하고 있어요.';
  const animation = marker.animate(frames, { duration: Math.max(850, (frames.length - 1) * 750), fill: 'forwards' });
  animation.onfinish = () => { status.textContent = '항해 다시보기가 끝났어요.'; };
}
