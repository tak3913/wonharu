import { BRAND } from '../brand.js';
import { voyagePhotoUrl } from './config.js';
import { boatSvg } from './boat-art.js';

const layouts = { album:'여행 앨범형', polaroid:'폴라로이드형', log:'항해일지형' };
const encode = text => String(text ?? '').replace(/[&<>"']/g,value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[value]);
const asset = name => '/assets/daylog/' + name;

async function load(url, access) {
  const response=await fetch(url,{headers:access ? { Authorization:'Bearer '+access } : {}});
  if (!response.ok) throw new Error('사진을 불러오지 못했습니다. 사진 공개 상태를 확인해주세요.');
  return response.blob();
}
async function imageFrom(blob) {
  const url=URL.createObjectURL(blob);
  try {
    const img=new Image();
    img.src=url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}
function crop(ctx,img,x,y,w,h) {
  const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
  const sw=w/scale, sh=h/scale;
  ctx.drawImage(img,(img.naturalWidth-sw)/2,(img.naturalHeight-sh)/2,sw,sh,x,y,w,h);
}
function lines(ctx,title,x,y,width) {
  let row='', index=0;
  for (const char of Array.from(title)) {
    if (ctx.measureText(row+char).width>width && row) {
      ctx.fillText(row,x,y+(index++)*56);
      row='';
      if (index===2) { ctx.fillText('…',x,y+index*56); return; }
    }
    row+=char;
  }
  ctx.fillText(row,x,y+index*56);
}
async function generate(journal,kind,files,publicImage,region) {
  await Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,1200))]);
  const type=layouts[kind] ? kind : 'album';
  const access=window.daylogAuth?.token();
  const photos=[];
  // At most three decoded user photos at a time.
  for (const file of files.slice(0,3)) photos.push(await imageFrom(await load(voyagePhotoUrl(journal.id,file,publicImage),access)));
  const [boat,logo,stamp]=await Promise.all([
    imageFrom(new Blob([boatSvg(journal.boat.design,journal.boat.equipment)],{type:'image/svg+xml'})),
    load(BRAND.logo).then(imageFrom),load(asset('stamp.svg')).then(imageFrom),
  ]);
  const canvas=document.createElement('canvas');
  canvas.width=900;
  canvas.height=1080;
  const ctx=canvas.getContext('2d');
  const bg=type==='polaroid' ? '#F6EFE3' : '#E5F1F7';
  ctx.fillStyle=bg;
  ctx.fillRect(0,0,900,1080);
  ctx.fillStyle='#F8FAFC';
  ctx.fillRect(34,34,832,1012);
  ctx.drawImage(logo,59,55,198,69);
  ctx.fillStyle='#153C59';
  ctx.font='750 46px system-ui, sans-serif';
  lines(ctx,journal.title,60,152,765);
  const slots=type==='polaroid' ? [[100,295,700,410],[105,730,318,145],[477,730,318,145]]
    : type==='log' ? [[65,295,515,565],[596,295,238,272],[596,587,238,273]]
    : [[60,292,780,418],[60,729,381,146],[459,729,381,146]];
  for (const [index,img] of photos.entries()) {
    const [x,y,w,h]=slots[index];
    if (type==='polaroid') { ctx.fillStyle='#FFF'; ctx.fillRect(x-13,y-13,w+26,h+34); }
    crop(ctx,img,x,y,w,h);
  }
  if (!photos.length) {
    ctx.fillStyle='#E5F1F7';
    ctx.fillRect(60,294,780,545);
    ctx.drawImage(boat,270,394,360,335);
  }
  const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'long'}).format(new Date(journal.date));
  const count=journal.stops.filter(stop=>stop.status==='visited').length;
  const note=journal.outcome==='full' ? '전체 완주' : '부분 탐험';
  ctx.fillStyle='#153C59';
  ctx.font='600 23px system-ui, sans-serif';
  ctx.fillText(date+' · '+(region || '서울'),60,932,560);
  ctx.fillText(`${count}/${journal.stops.length}곳 · ${note}`,60,977,560);
  ctx.drawImage(boat,644,901,92,87);
  ctx.drawImage(stamp,752,902,78,78);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  canvas.width=canvas.height=1;
  if (!blob) throw new Error('이미지를 만들지 못했습니다.');
  return blob;
}

export function addJournalPicture(root,journal,region,publicImage) {
  const section=document.createElement('details');
  section.className='journal-export community-panel';
  const files=journal.stops.flatMap(stop=>stop.photos.map((file,index)=>({file,tag:stop.name+' · 사진 '+(index+1)})));
  section.innerHTML=`<summary>항해일지 이미지 저장</summary><form id="journal-export-form" class="editor-fields">
    <label>템플릿<select name="layout">${Object.entries(layouts).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
    ${files.length ? `<fieldset><legend>최대 사진 3장 선택</legend><div class="export-picks">${files.map(({file,tag},i)=>
      `<label><input type="checkbox" name="photo" value="${encode(file)}" ${i<3 ? 'checked' : ''}> ${encode(tag)}</label>`).join('')}</div></fieldset>` : ''}
    <button type="submit" class="button primary">이미지 만들기</button><p role="status" data-export-status></p></form>
    <div data-export-preview></div>`;
  root.append(section);
  let output;
  const observer=new MutationObserver(()=>{
    if (section.isConnected) return;
    if (output) URL.revokeObjectURL(output);
    observer.disconnect();
  });
  observer.observe(root.parentElement || root,{childList:true,subtree:true});
  section.addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.target;
    const control=form.querySelector('button');
    const status=section.querySelector('[data-export-status]');
    const data=new FormData(form), selected=data.getAll('photo');
    if (selected.length>3) { status.textContent='사진을 최대 3장 선택해주세요.'; return; }
    control.disabled=true;
    status.textContent='이미지를 만드는 중입니다.';
    try {
      const blob=await generate(journal,data.get('layout'),selected,publicImage,region);
      if (!section.isConnected) return;
      if (output) URL.revokeObjectURL(output);
      output=URL.createObjectURL(blob);
      section.querySelector('[data-export-preview]').innerHTML=`<img src="${output}" alt="생성한 항해일지 이미지"><a class="button secondary" href="${output}" download="${BRAND.name}-voyage.png">PNG 저장</a>`;
      status.textContent='이미지를 만들었습니다.';
    } catch (error) { status.textContent=error.message+' 다시 시도할 수 있어요.'; }
    finally { control.disabled=false; }
  });
}
