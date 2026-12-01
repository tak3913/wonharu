const palettes = {
  ocean: ['#153C59','#367FA8','#F8FAFC','#87C9E5','#E9BC79'],
  cloud: ['#698CA3','#A9C9DA','#FFFFFF','#D7EFF9','#E9BC79'],
  classic: ['#71452E','#A97A51','#F8EFDB','#C6A689','#CD8A43'],
  blossom: ['#87576B','#C6819B','#FFF0F5','#F4B9CF','#DC8DA6'],
  midnight: ['#172C51','#3B5485','#DEEAFD','#6985B5','#F5CB7A'],
  forest: ['#19564D','#349783','#FDF9E7','#8FC5AC','#EACB81'],
  golden: ['#77501F','#BE8C42','#FFF4DB','#EAC37D','#F4CD70'],
};
const color = {
  'hull-ocean':'#153C59','hull-ivory':'#CEBD9C','sail-white':'#FFFFFF','sail-sky':'#B8E5F5',
};
const known = (values, key, fallback) => Object.hasOwn(values,key) ? values[key] : fallback;

export function boatSvg(design, equipment = {}) {
  const preset = equipment.preset || (design === 'white' ? 'cloud' : 'ocean');
  const [dark,light,cream,tail,flag] = known(palettes,preset,palettes.ocean);
  const hull = known(color,equipment.hull_color,dark), sail = known(color,equipment.sail_color,cream);
  const longHull = equipment.hull === 'hull-long' || preset === 'classic';
  const curved = equipment.sail === 'sail-curved' || preset === 'forest';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="personal-boat" viewBox="0 0 160 150" aria-hidden="true">
    <g data-layer="wake" fill="none" stroke-linecap="round"><ellipse cx="80" cy="128" rx="61" ry="12" fill="#C6DFEA" opacity=".6"/><path d="M12 137q10-5 20 0t20 0m41 2q10-5 20 0t20 0" stroke="#87C9E5" stroke-width="3"/></g>
    <g data-layer="hull"><path d="${longHull ? 'M11 103q62 15 140-6-10 26-35 33H39Z' : 'M18 103q54 14 124-5-9 23-26 32H43q-15-7-25-27Z'}" fill="${hull}"/><path d="M26 108q53 10 111-5l-6 8q-53 13-99 4Z" fill="${light}"/><path d="M44 122q55 2 81-8" fill="none" stroke="${tail}" opacity=".65" stroke-width="2"/></g>
    <g data-layer="sail"><path d="${curved ? 'M77 22q-9 36-51 77q26 9 51 3Z' : 'M77 24v78H27q23-28 50-78Z'}" fill="${sail}" stroke="${tail}" stroke-width="1.5"/><path d="M86 32q24 21 44 61l-44 9Z" fill="${tail}" stroke="${light}" stroke-width="1.5"/><path d="M83 17v88" stroke="${dark}" stroke-width="3" stroke-linecap="round"/><path d="M43 90q13-5 25-22" fill="none" stroke="#FFF" stroke-width="2" opacity=".75"/></g>
    <g data-layer="flag"><path d="M86 13q13 5 27 3-10 9-27 10Z" fill="${flag}"/>${equipment.flag==='flag-star' || preset==='midnight' ? '<path d="m96 16 1.5 2.6 3 .4-2.2 2 .5 2.8-2.8-1.4-2.6 1.4.5-2.8-2.2-2 3-.4Z" fill="#FFF"/>' : ''}</g>
    <g data-layer="ornament">${equipment.ornament==='ornament-lantern' || preset==='golden' ? '<path d="M123 104v-8q8-7 12 0v6" fill="#FFE4A8" stroke="#8C653A" stroke-width="2"/>' : preset==='blossom' ? '<path d="M125 93q8-7 10 2-2 7-10 6-7-5 0-8" fill="#F8E4EC"/>' : ''}</g>
  </svg>`;
}
