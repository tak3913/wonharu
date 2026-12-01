// A provider can implement render(course) with verified coordinates and route geometry.
// The schematic takes stop order only and makes no claims about streets or distances.
const schematic = {
  render(course) {
    const points = [[84, 158], [178, 100], [281, 64], [341, 137]].slice(0, course.stops.length);
    return `<figure class="map-preview">
      <svg viewBox="0 0 400 210" role="img" aria-label="${points.length}개 목적지의 방문 순서 예시">
        <rect width="400" height="210" fill="var(--mist)"/>
        <path d="M-15 178 Q90 78 171 125T415 50" fill="none" stroke="var(--sky)" stroke-opacity=".55" stroke-width="36"/>
        <path d="M6 54h111l34-42M25 116l62-34 99 6 73-67M198 200l58-61 96-10 45-36M273 208l45-46 82-13M60 210l56-29h109M250 35h59l42-33" fill="none" stroke="var(--white)" stroke-width="7"/>
        <path d="M10 154 53 173m47-149 24 33m70-11 19 38m58 81 26 39m58-174 32 17" fill="none" stroke="var(--white)" stroke-width="4"/>
        <polyline points="46,171 ${points.map(point => point.join(',')).join(' ')}" fill="none" stroke="var(--ocean)" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="3 6"/>
        <image x="16" y="147" width="38" height="38" href="/assets/daylog/sailboat.svg"/>
        <image x="352" y="13" width="35" height="35" href="/assets/daylog/compass.svg"/>
        ${points.map(([x, y], index) => `<circle cx="${x}" cy="${y}" r="12" fill="var(--deep)" stroke="white" stroke-width="2"/><text x="${x}" y="${y + 4}" text-anchor="middle" fill="white" font-size="11" font-weight="800">${index + 1}</text>`).join('')}
      </svg>
      <figcaption>방문 순서 예시 · 실제 지도 미연동</figcaption>
    </figure>`;
  },
};
export const renderMap = (course, provider = schematic) => provider.render(course);
