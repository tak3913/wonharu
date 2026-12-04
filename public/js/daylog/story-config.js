export const storyTiming = Object.freeze({
  intro: 1800,
  arrival: 700,
  photo: 3600,
  empty: 2500,
  outro: 3000,
  transition: 460,
  videoLoad: 3000,
  videoStall: 2200,
  videoMax: 20000,
  // 숏츠처럼 보이도록 장소 사이 이동(배가 지나가는) 장면은 짧게.
  travelMin: 700,
  travelMax: 1300,
});

export const storySpeeds = Object.freeze([0.75, 1, 1.25, 1.5, 2]);
