import { displayBrandName } from '../brand.js';
import { request } from './api.js';
import { boatImage } from './voyage-map.js';
import { compress, uploadWebp } from './image.js';
import { imageTypes, voyagePhotoUrl } from './config.js';

export const safe = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const day = value => value ? new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium'}).format(new Date(value)) : '';
const button = (title,props='',primary=false) => `<button class="button ${primary?'primary':'secondary'}" type="button" ${props}>${title}</button>`;
const badge = value => `<span class="badge">${safe(value)}</span>`;
const fallback = '/assets/daylog/photo-fallback.svg';
const profilePhoto = (id,file) => '/api/daylog/community/avatars/'+id+'/'+file+'.webp';
const journalUrl = id => '/journals/'+id;
const explorerUrl = id => '/explorers/'+id;
const headline = (title,desc='') => `<header class="community-title"><h1>${safe(title)}</h1>${desc?`<p>${safe(desc)}</p>`:''}</header>`;
const status = '<p class="community-status" role="status" data-status></p>';
const stamp = id => `<svg class="region-stamp" viewBox="0 0 96 84" aria-hidden="true"><use href="/assets/daylog/region-stamps.svg#stamp-${safe(id)}"></use></svg>`;
const regionName = (options,id) => options.regions.find(item=>item.id===id)?.name || '서울';
const disabled = value => value ? 'disabled' : '';
const option = (value,name,current,extra='') => `<option value="${safe(value)}" ${value===current?'selected':''} ${extra}>${safe(name)}</option>`;
const author = (person={}) => {
  const { id, avatar } = person;
  const nickname = displayBrandName(person.nickname);
  const face=avatar && id ? `<img class="community-avatar" src="${profilePhoto(id,avatar)}" alt="" loading="lazy">`
    : '<span class="community-avatar avatar-placeholder" aria-hidden="true">✧</span>';
  return id ? `<a class="community-author" href="${explorerUrl(id)}">${face}<strong>${safe(nickname)}</strong></a>`
    : `<span class="community-author">${face}<strong>${safe(nickname)}</strong></span>`;
};
const reportButton = (kind,id) => button('신고',`data-report="${kind}:${id}"`);
const noContent = text => `<div class="community-empty"><img src="/assets/daylog/compass.svg" alt=""><p>${safe(text)}</p></div>`;
const begin = (root,heading) => {
  root.innerHTML=`<section class="frame community-page">${heading}${status}<div data-community-content></div></section>`;
  return {
    panel:root.querySelector('[data-community-content]'),
    message:value=>{const area=root.querySelector('[data-status]'); if (area) area.textContent=value;},
  };
};
const copy = async path => {
  const url=new URL(path,location.origin).href;
  if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(url); return; } catch {}
  }
  window.prompt('공유 링크',url);
};

function feedCard(post,options,compact=false) {
  const cover=post.cover ? voyagePhotoUrl(post.id,post.cover,true) : fallback;
  return `<article class="feed-card"><a class="feed-photo" href="${journalUrl(post.id)}"><img src="${cover}" alt="" loading="lazy" decoding="async"></a>
    <div class="feed-copy">${author(post.author)}<p class="feed-region">${safe(regionName(options,post.region))} · ${post.visited}곳 방문</p>
    <h2><a href="${journalUrl(post.id)}">${safe(post.title)}</a></h2>
    ${post.introduction ? `<p class="feed-intro">${safe(post.introduction)}</p>`:''}
    ${compact ? '' : `<div class="feed-images">${post.images.map(photo=>`<img src="${voyagePhotoUrl(post.id,photo,true)}" alt="항해일지 사진" loading="lazy" decoding="async">`).join('')}</div>
    <div class="feed-boat">${boatImage(post.boat.design,post.boat.equipment)}<span>${safe(post.boat.name)}</span></div>`}
    <div class="feed-actions">${button('좋아요 '+post.likes,`data-feed-reaction="${post.id}:like" aria-pressed="${post.liked}"`)}
    <a class="button secondary" href="${journalUrl(post.id)}#journal-social">댓글 ${post.comments}</a>
    ${button(post.saved?'저장됨':'저장',`data-feed-reaction="${post.id}:bookmark" aria-pressed="${post.saved}"`)}
    ${button('공유',`data-feed-share="${post.id}"`)}</div>
    ${!compact && post.courseSlug?`<a class="text-link" href="/courses/${encodeURIComponent(post.courseSlug)}">나도 이 항로 탐험하기</a>`:''}</div></article>`;
}
export function homeJournals(root,items,options) {
  if (!root) return;
  root.innerHTML=items.length ? `<section class="content-section"><div class="section-heading"><div><h2>탐험가들의 항해일지</h2></div>
    <a class="text-link" href="/community">커뮤니티 보기</a></div><div class="feed-grid">${items.slice(0,3).map(item=>feedCard(item,options,true)).join('')}</div></section>` : '';
}

// Used by the feed and home journals so a failed response leaves the previous reaction intact.
export function feedAction(event,{ login,userId,toast }) {
  const control=event.target.closest('button');
  if (!control) return;
  if (control.dataset.feedShare) { void copy(journalUrl(control.dataset.feedShare)).then(()=>toast('공유 링크를 준비했습니다.')); return; }
  if (!control.dataset.feedReaction || control.disabled) return;
  if (!userId) { login(); return; }
  const [id,kind]=control.dataset.feedReaction.split(':');
  const active=control.getAttribute('aria-pressed')!=='true';
  control.disabled=true;
  request('/community/journals/'+id+'/reaction',{method:'PUT',body:{kind,active}}).then(result=>{
    control.setAttribute('aria-pressed',String(kind==='like'?result.liked:result.saved));
    control.textContent=kind==='like'?'좋아요 '+result.likes:result.saved?'저장됨':'저장';
  },error=>toast(error.message)).finally(()=>{control.disabled=false;});
}

async function feedView(root,ctx,events) {
  const params=new URLSearchParams(location.search);
  const modes={recommended:'추천',following:'팔로잉',latest:'최신'};
  const saved=params.get('mode')==='saved';
  let filter={mode:saved?'saved':Object.hasOwn(modes,params.get('mode'))?params.get('mode'):'recommended',region:params.get('region')||'',theme:params.get('theme')||''};
  const {panel,message}=begin(root,headline(saved?'저장한 항해일지':'커뮤니티','탐험가들이 하루를 어떻게 보냈는지 만나보세요.'));
  panel.innerHTML=`<div class="feed-filters"><div class="editor-actions" data-feed-modes></div>
    <label>지역<select name="region">${option('','전체 지역',filter.region)}${ctx.options.regions.filter(r=>r.type==='district'||r.type==='neighborhood').map(r=>option(r.id,r.name,filter.region)).join('')}</select></label>
    <label>테마<select name="theme">${option('','전체 테마',filter.theme)}${ctx.options.categories.map(r=>option(r.id,r.name,filter.theme)).join('')}</select></label></div>
    <div class="feed-grid" data-feed-items></div><div class="editor-bottom" data-feed-more></div>`;
  const grid=panel.querySelector('[data-feed-items]'), more=panel.querySelector('[data-feed-more]');
  let next=null, counter=0;
  const modesBar=()=>{ panel.querySelector('[data-feed-modes]').innerHTML=saved?'<a class="text-link" href="/community">전체 커뮤니티</a>'
    :Object.entries(modes).map(([id,title])=>button(title,`data-mode="${id}" aria-pressed="${filter.mode===id}"`,id===filter.mode)).join(''); };
  const fetchPage=async append=>{
    if ((filter.mode==='following'||filter.mode==='saved')&&!ctx.userId) {
      grid.innerHTML=noContent('로그인하면 이 항해일지를 볼 수 있어요.')+button('로그인','data-login',true);
      more.innerHTML='';
      return;
    }
    const version=++counter;
    if (!append) grid.innerHTML='';
    message('항해일지를 불러오는 중입니다.');
    const args=new URLSearchParams({mode:filter.mode,offset:append?next:0});
    if(filter.region) args.set('region',filter.region);
    if(filter.theme) args.set('theme',filter.theme);
    try {
      const data=await request('/community/feed?'+args,{signal:events.signal});
      if (!ctx.isCurrent()||version!==counter) return;
      grid.insertAdjacentHTML('beforeend',data.items.map(item=>feedCard(item,ctx.options)).join(''));
      if(!grid.children.length) grid.innerHTML=noContent('이 조건에 맞는 공개 항해일지가 아직 없어요.');
      next=data.next;
      more.innerHTML=next===null?'':button('항해일지 더 보기','data-more-feed');
      message('');
    } catch(error) { if (!events.signal.aborted && version===counter) message(error.message); }
  };
  const update=()=>{
    const url=new URLSearchParams(Object.entries(filter).filter(([,value])=>value));
    history.replaceState(null,'','/community?'+url);
    modesBar();
    more.innerHTML='';
    void fetchPage(false);
  };
  panel.addEventListener('change',event=>{
    if (!['region','theme'].includes(event.target.name)) return;
    filter[event.target.name]=event.target.value;
    update();
  },{signal:events.signal});
  panel.addEventListener('click',event=>{
    const control=event.target.closest('button');
    if (!control) return;
    if(control.dataset.mode) { filter.mode=control.dataset.mode; update(); }
    if('moreFeed' in control.dataset && next!==null) { control.disabled=true; void fetchPage(true).finally(()=>{control.disabled=false;}); }
    feedAction(event,ctx);
  },{signal:events.signal});
  modesBar();
  await fetchPage(false);
}

const slotNames={preset:'전체 프리셋',hull:'선체',hull_color:'선체 색상',sail:'돛',sail_color:'돛 색상',flag:'깃발',ornament:'장식'};
function shipyardView(root,ctx,events,account) {
  const {panel,message}=begin(root,headline('나의 조선소','획득한 부품을 골라 나만의 배를 꾸며보세요.'));
  let name=account.boat.name, equipment={...account.boat.equipment};
  const activePreset=()=>equipment.preset || (account.boat.design==='white'?'cloud':'ocean');
  function render() {
    panel.innerHTML=`<form id="shipyard-form" class="shipyard-layout"><section class="community-panel shipyard-stage">
      <div class="shipyard-water" data-boat-preview>${boatImage(account.boat.design,{preset:activePreset(),...equipment})}</div>
      <label>배 이름<input name="name" value="${safe(name)}" required maxlength="40"></label>
      <div class="tag-row" data-equipped>${Object.values(equipment).map(id=>badge(account.items.find(item=>item.id===id)?.name||id)).join('') || badge('기본 장착')}</div></section>
      <section class="community-panel editor-fields"><h2>꾸미기 아이템</h2>
      <div class="shipyard-presets">${account.items.filter(item=>item.slot==='preset').map(item=>`<button type="button" class="preset-tile"
        data-preset="${item.id}" aria-pressed="${activePreset()===item.id}" ${disabled(!item.owned)}>
        ${boatImage('ocean',{preset:item.id})}<strong>${safe(item.name)}</strong>${item.owned?'':`<small>잠김 · ${safe(item.reason)}</small>`}</button>`).join('')}</div>
      <div class="shipyard-fields">${Object.entries(slotNames).filter(([key])=>key!=='preset').map(([key,label])=>`<label>${label}<select name="${key}">
        ${option('','프리셋 기본값',equipment[key]||'')}${account.items.filter(item=>item.slot===key).map(item=>{
          const compatible=!item.presets.length||item.presets.includes(activePreset());
          return option(item.id,item.name+(!item.owned?' · 잠김: '+item.reason:!compatible?' · 이 프리셋과 호환되지 않음':''),equipment[key]||'',disabled(!item.owned||!compatible));
        }).join('')}</select></label>`).join('')}</div>
      <details><summary>내 인벤토리 · ${account.items.filter(item=>item.owned).length}개</summary><ul class="inventory-list">
      ${account.items.filter(item=>item.owned).map(item=>`<li>${safe(item.name)} · ${safe(item.reason)} · ${safe(day(item.acquiredAt))}</li>`).join('')}</ul></details>
      <div class="editor-actions"><button class="button primary" type="submit">장착 저장</button>${button('취소','data-cancel')}${button('기본값 복원','data-reset-boat')}</div></section></form>`;
  }
  panel.addEventListener('input',event=>{if(event.target.name==='name') name=event.target.value;},{signal:events.signal});
  panel.addEventListener('change',event=>{
    if (!Object.hasOwn(slotNames,event.target.name)) return;
    if (event.target.value) equipment[event.target.name]=event.target.value;
    else delete equipment[event.target.name];
    render();
    panel.querySelector(`select[name="${event.target.name}"]`)?.focus({preventScroll:true});
  },{signal:events.signal});
  panel.addEventListener('click',event=>{
    const control=event.target.closest('button');
    if (!control) return;
    if (control.dataset.preset) {
      equipment.preset=control.dataset.preset;
      for(const [key,id] of Object.entries(equipment)) {
        const item=account.items.find(entry=>entry.id===id);
        if(item.presets.length&&!item.presets.includes(activePreset())) delete equipment[key];
      }
    } else if ('cancel' in control.dataset) { name=account.boat.name; equipment={...account.boat.equipment}; }
    else if ('resetBoat' in control.dataset) equipment={preset:'ocean'};
    else return;
    render();
  },{signal:events.signal});
  panel.addEventListener('submit',async event=>{
    event.preventDefault();
    const control=event.submitter;
    control.disabled=true;
    try {
      account=await request('/community/equipment',{ method:'PUT',body:{name,equipment},signal:events.signal });
      if (!ctx.isCurrent()) return;
      name=account.boat.name;
      equipment={...account.boat.equipment};
      render();
      message('배를 저장했습니다.');
    } catch(error) { if (!events.signal.aborted) message(error.message); }
    finally { control.disabled=false; }
  },{signal:events.signal});
  render();
}

function collectionView(root,ctx,events,account) {
  const acquired=account.stamps.filter(item=>item.acquiredAt).length;
  let tab=new URLSearchParams(location.search).get('tab')==='achievements'?'achievements':'stamps';
  const {panel}=begin(root,headline('나의 탐험 도감','방문한 서울의 장소와 항해에서 획득한 업적을 모았어요.'));
  const render=()=>{
    panel.innerHTML=`<div class="editor-actions collection-tabs">${button('서울 탐험 도감','data-collection="stamps"',tab==='stamps')}
      ${button('업적과 보상','data-collection="achievements"',tab==='achievements')}<a class="button secondary" href="/shipyard">조선소</a></div>
      ${tab==='stamps'? `<div class="community-panel collection-progress"><h2>서울 자치구 ${acquired}/${account.stamps.length}곳</h2>
      <progress value="${acquired}" max="${account.stamps.length}" aria-label="서울 도감 진행도"></progress>
      <p class="collection-note">완료한 항해에서 방문으로 기록한 목적지 기준이에요. 수동 기록을 포함하므로 실제 위치 인증을 뜻하지 않아요.</p></div>
      <ul class="stamp-grid">${account.stamps.map(item=>`<li class="${item.acquiredAt?'stamp-owned':'stamp-locked'}">${stamp(item.id)}
        <strong>${safe(item.name)}</strong><small>${item.acquiredAt?safe(day(item.acquiredAt)):'미획득'}</small>
        <a href="/discover?region=${item.id}">지역 코스</a>${item.voyageId?`<a href="/voyages/${item.voyageId}?view=journal">첫 항해일지</a>`:''}</li>`).join('')}</ul>`
      :`<ul class="achievement-list">${account.achievements.map(item=>`<li class="community-panel"><div>
      <h2>${safe(item.name)}</h2><p>${safe(item.criterion)}</p><p>보상 · ${item.rewards.map(safe).join(', ')}</p></div>
      <div>${item.acquiredAt?badge('획득 · '+day(item.acquiredAt)):`<span>${Math.min(item.progress,item.threshold)}/${item.threshold}</span>`}
      <progress value="${Math.min(item.progress,item.threshold)}" max="${item.threshold}" aria-label="${safe(item.name)} 진행도"></progress></div></li>`).join('')}</ul>`}`;
  };
  panel.addEventListener('click',event=>{
    const selected=event.target.closest('[data-collection]')?.dataset.collection;
    if (!selected) return;
    tab=selected;
    history.replaceState(null,'','/collection?tab='+tab);
    render();
  },{signal:events.signal});
  render();
}

async function settingsView(root,ctx,events,account) {
  const {panel,message}=begin(root,headline('프로필 편집','다른 탐험가에게 보이는 나의 모습과 공개 범위를 정해요.'));
  let profile=account.profile;
  // Boat visibility lives in the member state (Phase 6); older servers simply hide the option.
  let showBoat=await request('/member',{signal:events.signal}).then(data=>data.showBoat).catch(()=>null);
  if(!ctx.isCurrent())return;
  let pending=null, removeAvatar=false, preview, saved;
  const revoke=()=>{ for(const url of [preview,saved]) if(url) URL.revokeObjectURL(url); };
  events.signal.addEventListener('abort',revoke,{once:true});
  const initial=()=>safe((profile.nickname||'탐').slice(0,1));
  const render=()=>{
    panel.innerHTML=`<section class="community-panel"><form class="profile-edit" id="explorer-form" novalidate>
      <div class="avatar-editor"><div class="avatar-preview" data-avatar-preview>${initial()}</div>
        <input id="avatar-file" type="file" accept="${imageTypes.join(',')}" aria-label="프로필 사진 선택">
        <div class="avatar-actions"><label class="button secondary small" for="avatar-file">${profile.avatar||pending?'사진 변경':'사진 추가'}</label>
        ${(profile.avatar&&!removeAvatar)||pending?'<button class="button quiet small" type="button" data-avatar-remove>사진 삭제</button>':''}</div>
        <p class="field-hint" data-avatar-note>${pending?'저장하면 새 사진이 적용돼요.':removeAvatar?'저장하면 사진이 삭제돼요.':'JPG·PNG·WebP, 자동으로 압축돼요.'}</p></div>
      <div class="editor-fields">
        <div class="field"><label for="profile-nickname">닉네임</label><input id="profile-nickname" name="nickname" value="${safe(profile.nickname)}" minlength="2" maxlength="20" required aria-describedby="profile-nickname-hint">
          <p class="field-hint" id="profile-nickname-hint">2~20자, 다른 탐험가와 겹치지 않아야 해요.</p></div>
        <div class="field"><label for="profile-intro">소개</label><textarea id="profile-intro" name="introduction" maxlength="500" rows="4" placeholder="좋아하는 하루를 소개해 주세요.">${safe(profile.introduction)}</textarea></div>
        <fieldset class="visibility-list"><legend>공개 범위</legend>
          <label class="switch"><input type="checkbox" name="visible" ${profile.visible?'checked':''}><span>프로필 공개<small>끄면 다른 탐험가가 내 프로필과 항해일지를 볼 수 없어요.</small></span></label>
          ${showBoat===null?'':`<label class="switch"><input type="checkbox" name="showBoat" ${showBoat?'checked':''}><span>나의 배 공개<small>공개 프로필에 내 배를 보여줘요.</small></span></label>`}
          <label class="switch"><input type="checkbox" name="showCollection" ${profile.showCollection?'checked':''}><span>탐험 도감 공개<small>공개 프로필에 도감과 업적을 보여줘요.</small></span></label></fieldset>
        <div class="editor-actions"><button class="button primary" type="submit">저장</button><button class="button secondary" type="button" data-profile-cancel>취소</button>
        ${profile.visible?`<a class="button quiet" href="${explorerUrl(profile.id)}">공개 프로필 보기</a>`:''}</div>
        <p class="field-hint">차단 관리와 계정 삭제는 <a class="text-link" href="/settings#service">계정 설정</a>에서 할 수 있어요.</p></div></form></section>`;
    paint();
  };
  const paint=()=>{
    const box=panel.querySelector('[data-avatar-preview]');
    const show=url=>{ if(box.isConnected) box.innerHTML=`<img src="${url}" alt="프로필 사진 미리보기">`; };
    if(pending) return show(preview);
    if(removeAvatar||!profile.avatar) return;
    if(saved) return show(saved);
    fetch(profilePhoto(profile.id,profile.avatar),{headers:{Authorization:'Bearer '+window.daylogAuth.token()},signal:events.signal})
      .then(response=>response.ok?response.blob():null).then(blob=>{ if(blob&&ctx.isCurrent()){ saved=URL.createObjectURL(blob); show(saved); } }).catch(()=>{});
  };
  const draft=()=>{
    const form=panel.querySelector('#explorer-form'), fields=new FormData(form);
    return {nickname:String(fields.get('nickname')).trim(),introduction:fields.get('introduction'),visible:fields.has('visible'),showCollection:fields.has('showCollection'),showBoat:fields.has('showBoat')};
  };
  panel.addEventListener('change',async event=>{
    if(event.target.id!=='avatar-file'||!event.target.files[0])return;
    const file=event.target.files[0];
    if(!imageTypes.includes(file.type)){message('JPG, PNG, WebP 사진만 올릴 수 있어요.');return;}
    const keep=draft();
    try {
      pending=await compress(file);
      if(preview) URL.revokeObjectURL(preview);
      preview=URL.createObjectURL(pending);
      removeAvatar=false;
      profile={...profile,nickname:keep.nickname,introduction:keep.introduction,visible:keep.visible,showCollection:keep.showCollection};
      if(showBoat!==null) showBoat=keep.showBoat;
      render(); message('미리보기예요. 저장하면 적용돼요.');
    } catch(error){ message(error.message); }
  },{signal:events.signal});
  panel.addEventListener('click',event=>{
    if(event.target.closest('[data-avatar-remove]')){
      const keep=draft();
      profile={...profile,nickname:keep.nickname,introduction:keep.introduction,visible:keep.visible,showCollection:keep.showCollection};
      if(showBoat!==null) showBoat=keep.showBoat;
      if(pending){ pending=null; } else removeAvatar=true;
      render();
    }
    if(event.target.closest('[data-profile-cancel]')){
      pending=null; removeAvatar=false; profile=account.profile;
      location.assign('/my-log');
    }
  },{signal:events.signal});
  panel.addEventListener('submit',async event=>{
    if(event.target.id!=='explorer-form')return;
    event.preventDefault();
    const values=draft(), nickname=panel.querySelector('#profile-nickname');
    if(values.nickname.length<2||values.nickname.length>20){message('닉네임은 2~20자로 입력해주세요.');nickname.focus();return;}
    const control=event.submitter;
    control.disabled=true;
    try {
      let data=await request('/community/profile',{method:'PUT',body:{nickname:values.nickname,introduction:values.introduction,visible:values.visible,showCollection:values.showCollection},signal:events.signal});
      if(showBoat!==null && values.showBoat!==showBoat){ await request('/member/boat-visibility',{method:'PUT',body:{show:values.showBoat},signal:events.signal}); showBoat=values.showBoat; }
      if(pending){
        data=await uploadWebp('/api/daylog/community/avatar?file='+crypto.randomUUID(),pending,window.daylogAuth.token(),value=>message('프로필 사진 업로드 '+value+'%'));
        pending=null;
        if(saved){ URL.revokeObjectURL(saved); saved=undefined; }
      } else if(removeAvatar){ await request('/member/avatar',{method:'DELETE',signal:events.signal}); data={profile:{...data.profile,avatar:null}}; removeAvatar=false; }
      if(!ctx.isCurrent())return;
      profile={...data.profile,nickname:values.nickname,introduction:values.introduction,visible:values.visible,showCollection:values.showCollection};
      account={...account,profile};
      render(); message('프로필을 저장했습니다.');
    } catch(error){ if(!events.signal.aborted){ message(error.message); if(error.status===409) nickname.focus(); } }
    finally { control.disabled=false; }
  },{signal:events.signal});
  render();
}
async function profileView(root,ctx,events) {
  const id=root.dataset.slug;
  const profile=await request('/community/explorers/'+id,{signal:events.signal});
  if (!ctx.isCurrent())return;
  const {panel,message}=begin(root,headline(displayBrandName(profile.nickname)));
  let relationshipType='followers', relationNext=null;
  panel.innerHTML=`<section class="profile-header community-panel"><div>${author(profile)}
    ${profile.introduction?`<p class="journal-note">${safe(profile.introduction)}</p>`:''}
    <p class="community-subhead"><span data-followers>${profile.followers}명 팔로워</span> · 팔로잉 ${profile.following}명 · 공개 완주 ${profile.full}회</p>
    <div class="editor-actions">${profile.own?'<a class="button secondary" href="/profile-settings">프로필 편집</a>':`
    ${button(profile.followed?'팔로우 취소':'팔로우',`data-follow aria-pressed="${profile.followed}"`,!profile.followed)}
    ${button('차단','data-block')}${reportButton('profile',id)}`}</div></div>
    <div class="profile-boat">${profile.boat?.name?boatImage(profile.boat.design,profile.boat.equipment):''}<span>${safe(profile.boat?.name)}</span></div></section>
    <div class="community-two"><section class="community-panel"><h2>공개 코스</h2>
    ${profile.courses.length?`<ul class="profile-links">${profile.courses.map(item=>`<li><a href="/courses/${encodeURIComponent(item.slug)}">${safe(item.title)}</a></li>`).join('')}</ul>`:'<p>공개 코스가 없어요.</p>'}</section>
    <section class="community-panel"><h2>공개 항해일지</h2>${profile.journals.length?`<ul class="profile-links">${profile.journals.map(item=>`<li><a href="${journalUrl(item.id)}">${safe(item.title)}</a></li>`).join('')}</ul>`:'<p>공개 항해일지가 없어요.</p>'}</section></div>
    ${profile.stamps!==null?`<section class="community-panel"><h2>공개 탐험 도감</h2>${profile.stamps.length?`<ul class="stamp-grid">${profile.stamps.map(item=>`<li>${stamp(item.id)}<strong>${safe(item.name)}</strong></li>`).join('')}</ul>`:'<p>아직 획득한 지역이 없어요.</p>'}</section>`:''}
    <section class="community-panel"><div class="editor-actions">${button('팔로워','data-relations="followers"',true)}${button('팔로잉','data-relations="following"')}</div>
    <div data-relationships></div><div data-relationships-more></div></section>`;
  const list=panel.querySelector('[data-relationships]');
  const more=panel.querySelector('[data-relationships-more]');
  const fetchRelations=async append=>{
    const type=relationshipType;
    const data=await request('/community/explorers/'+id+'/relations?type='+type+'&offset='+(append?relationNext:0),{signal:events.signal});
    if(!ctx.isCurrent()||type!==relationshipType)return;
    const content=data.items.map(item=>`<li>${author(item)}</li>`).join('');
    if(append)list.querySelector('ul')?.insertAdjacentHTML('beforeend',content);
    else list.innerHTML=content?`<ul class="relationship-list">${content}</ul>`:'<p>표시할 탐험가가 없어요.</p>';
    relationNext=data.next;
    more.innerHTML=relationNext===null?'':button('더 보기','data-relation-more');
  };
  panel.addEventListener('click',async event=>{
    const control=event.target.closest('button');
    if(!control||control.disabled)return;
    const data=control.dataset;
    if(!data.relations&&!('relationMore' in data)&&!('follow' in data)&&!('block' in data))return;
    if(!ctx.userId&&('follow' in data||'block' in data)){ctx.login();return;}
    control.disabled=true;
    try {
      if(data.relations) {
        relationshipType=data.relations;
        for(const tab of panel.querySelectorAll('[data-relations]')) {
          tab.classList.toggle('primary',tab===control); tab.classList.toggle('secondary',tab!==control);
        }
        await fetchRelations(false);
      } else if ('relationMore' in data) await fetchRelations(true);
      else if ('follow' in data) {
        const before=profile.followed;
        const result=await request('/community/explorers/'+id+'/follow',{method:'PUT',body:{active:!before},signal:events.signal});
        profile.followed=result.active;
        if(before!==result.active)profile.followers+=result.active?1:-1;
        control.textContent=result.active?'팔로우 취소':'팔로우';
        control.setAttribute('aria-pressed',String(result.active));
        panel.querySelector('[data-followers]').textContent=profile.followers+'명 팔로워';
      } else if(window.confirm('이 탐험가를 차단할까요? 서로의 팔로우 관계가 해제됩니다.')){
        await request('/community/explorers/'+id+'/block',{method:'PUT',body:{active:true},signal:events.signal});
        location.assign('/settings#service');
      }
    } catch(error){ if(!events.signal.aborted)message(error.message); }
    finally { control.disabled=false; }
  },{signal:events.signal});
  await fetchRelations(false);
}

const noticeNames={
  follow:'새 팔로워',course_like:'내 코스 좋아요',course_full:'내 코스 완주',journal_like:'일지 좋아요',
  comment:'일지 댓글',achievement:'업적 획득',item:'배 아이템 획득',stamp:'지역 스탬프 획득',
};
async function notificationView(root,ctx,events) {
  const {panel,message}=begin(root,headline('알림'));
  let items=[],next=null,preferences={},unread=0;
  function render(){
    panel.innerHTML=`<section class="community-panel"><div class="community-between"><h2>읽지 않은 알림 <span data-unread>${unread}</span>개</h2>
      ${button('전체 읽음','data-read-all')}</div>${items.length?`<ul class="notice-list">${items.map(item=>`<li class="${item.read?'':'notice-new'} ${['achievement','item','stamp'].includes(item.type)?'reward-notice':''}">
      <div><strong>${safe(noticeNames[item.type])}</strong><p>${safe(item.actor ? displayBrandName(item.actor) : item.subject || day(item.when))}</p></div>
      ${item.href?`<a class="button secondary" href="${safe(item.href)}" data-notice-link="${item.id}">보기</a>`:''}
      ${item.read?'':button('읽음',`data-read-notice="${item.id}"`)}</li>`).join('')}</ul>`:noContent('표시할 알림이 없어요.')}
      ${next!==null?button('알림 더 보기','data-more-notices'):''}</section>
      <details class="community-panel"><summary>알림 설정</summary><div class="notice-settings">${Object.entries(preferences).map(([id,enabled])=>
        `<label><input type="checkbox" data-notice-kind="${id}" ${enabled?'checked':''}> ${safe(noticeNames[id])}</label>`).join('')}</div></details>`;
  }
  const load=async append=>{
    const data=await request('/community/notifications?offset='+(append?next:0),{signal:events.signal});
    if(!ctx.isCurrent())return;
    items=append?[...items,...data.items]:data.items;
    ({next,preferences,unread}=data);
    render();
  };
  panel.addEventListener('click',async event=>{
    const control=event.target.closest('[data-read-all],[data-read-notice],[data-more-notices],[data-notice-link]');
    if(!control)return;
    const data=control.dataset;
    if(data.noticeLink)event.preventDefault();
    control.disabled=true;
    try {
      if ('moreNotices' in data) await load(true);
      else {
        await request('/community/notifications/read',{method:'PUT',body:{id:data.readNotice||data.noticeLink||null},signal:events.signal});
        if (data.noticeLink) { location.assign(control.href);return; }
        await load(false);
      }
    } catch(error){if(!events.signal.aborted){message(error.message); if(data.noticeLink)location.assign(control.href);}}
    finally{control.disabled=false;}
  },{signal:events.signal});
  panel.addEventListener('change',async event=>{
    const control=event.target;
    const kind=control.dataset.noticeKind;
    if(!kind)return;
    control.disabled=true;
    try {
      await request('/community/notifications/preference',{method:'PUT',body:{kind,enabled:control.checked},signal:events.signal});
      await load(false);
      const details=panel.querySelector('details');
      if(details)details.open=true;
    } catch(error){if(!events.signal.aborted){control.checked=!control.checked;message(error.message);}}
    finally{control.disabled=false;}
  },{signal:events.signal});
  await load(false);
}

async function reportsView(root,ctx,events) {
  const {panel,message}=begin(root,headline('신고 검토'));
  let items=[],next=null;
  const render=()=>{
    panel.innerHTML=`<section class="community-panel"><h2>신고 목록</h2>${items.length?`<ul class="log-list">${items.map(item=>`<li><div>
      <strong>${safe(item.kind)} · ${safe(item.reason)}</strong><p>${safe(item.detail)}</p>
      ${item.content?`<a class="text-link" href="${safe(item.content.href)}">${safe(item.content.label)}</a>`:'<span>현재 콘텐츠 비공개 또는 삭제됨</span>'}
      <small>${safe(day(item.createdAt))}</small></div>
      <label>처리 상태<select data-report-state="${item.id}">${Object.entries({open:'대기',reviewed:'검토 완료',dismissed:'기각'}).map(([value,name])=>option(value,name,item.status)).join('')}</select></label>
      </li>`).join('')}</ul>`:noContent('신고가 없어요.')}${next===null?'':button('신고 더 보기','data-more-reports')}</section>`;
  };
  const load=async append=>{
    const result=await request('/community/admin/reports?offset='+(append?next:0),{signal:events.signal});
    if(!ctx.isCurrent())return;
    items=append?[...items,...result.items]:result.items; next=result.next; render();
  };
  panel.addEventListener('click',event=>{
    if(event.target.closest('[data-more-reports]')) void load(true).catch(error=>{if(!events.signal.aborted)message(error.message);});
  },{signal:events.signal});
  panel.addEventListener('change',async event=>{
    const control=event.target, id=control.dataset.reportState;
    if(!id)return;
    const item=items.find(entry=>entry.id===id);
    control.disabled=true;
    try {
      await request('/community/admin/reports/'+id,{method:'PUT',body:{status:control.value},signal:events.signal});
      item.status=control.value; message('처리 상태를 저장했습니다.');
    } catch(error){if(!events.signal.aborted){control.value=item.status;message(error.message);}}
    finally{control.disabled=false;}
  },{signal:events.signal});
  await load(false);
}

export function mountCommunity(root,ctx) {
  const events=new AbortController();
  const view=root.dataset.page;
  const run=async()=>{
    if(view==='community')return feedView(root,ctx,events);
    if(view==='explorer')return profileView(root,ctx,events);
    if(view==='inbox')return notificationView(root,ctx,events);
    if(view==='reports')return reportsView(root,ctx,events);
    if(view==='operations')return (await import('./operations.js')).operationsView(root,ctx,events,{begin,headline,safe,day,button,option,noContent});
    const account=await request('/community/account',{signal:events.signal});
    if(!ctx.isCurrent())return;
    if(view==='collection')return collectionView(root,ctx,events,account);
    if(view==='shipyard')return shipyardView(root,ctx,events,account);
    return settingsView(root,ctx,events,account);
  };
  void run().catch(error=>{
    if(!events.signal.aborted&&ctx.isCurrent()){
      const {panel}=begin(root,headline(error.status===404?'페이지를 찾을 수 없어요':'잠시 연결이 끊겼어요'));
      panel.innerHTML=noContent(error.status===404?'비공개, 차단 또는 접근 권한을 확인해주세요.':error.message)
        + '<a class="button secondary" href="/community">커뮤니티</a>';
    }
  });
  return ()=>events.abort();
}

export function connectJournalSocial(root,journal,ctx) {
  const events=new AbortController();
  const block=document.createElement('section');
  block.id='journal-social';
  block.className='community-panel journal-social';
  root.append(block);
  let social, comments=[], next=null, editing=null;
  const message=text=>{const node=block.querySelector('[data-status]');if(node)node.textContent=text;};
  const render=()=>{
    block.innerHTML=`<div class="community-between"><div><h2>항해일지 반응과 댓글</h2>${author(social.author)}</div>
    <div class="editor-actions">${button('좋아요 '+social.likes,`data-social-reaction="like" aria-pressed="${social.liked}"`)}
    ${button(social.saved?'저장됨':'저장',`data-social-reaction="bookmark" aria-pressed="${social.saved}"`)}${social.own?'':reportButton('journal',journal.id)}</div></div>
    <div>${comments.length?`<ol class="comment-list">${comments.map(item=>`<li><header>${author(item.author)}<time>${safe(day(item.date))}${item.edited?' · 수정됨':''}</time></header>
      <p>${safe(item.body)}</p><div class="editor-actions">${item.own?`${button('수정',`data-edit-comment="${item.id}"`)}${button('삭제',`data-delete-comment="${item.id}"`)}`:reportButton('comment',item.id)}</div></li>`).join('')}</ol>`:'<p>첫 댓글을 남겨보세요.</p>'}</div>
    ${next!==null?button('댓글 더 보기','data-more-comments'):''}
    ${ctx.userId?`<form id="journal-comment" class="editor-fields"><label>댓글<textarea name="body" rows="3" maxlength="500" required>${safe(editing?.body)}</textarea></label>
      <div class="editor-actions"><button type="submit" class="button primary">${editing?'수정 저장':'댓글 남기기'}</button>${editing?button('수정 취소','data-cancel-comment'):''}</div></form>`:button('로그인하고 댓글 남기기','data-login',true)}${status}`;
  };
  const url='/community/journals/'+journal.id;
  const load=async append=>{
    const data=await request(url+'?offset='+(append?next:0),{signal:events.signal});
    if(!ctx.isCurrent())return;
    social=data;
    comments=append?[...comments,...data.commentsPage.items]:data.commentsPage.items;
    next=data.commentsPage.next;
    render();
  };
  block.addEventListener('submit',async event=>{
    event.preventDefault();
    const control=event.submitter;
    const body=new FormData(event.target).get('body');
    control.disabled=true;
    try {
      await request(url+'/comments/'+(editing?.id||crypto.randomUUID()),{method:'PUT',body:{action:editing?'edit':'create',body},signal:events.signal});
      editing=null; await load(false);
    }catch(error){if(!events.signal.aborted)message(error.message);}
    finally{control.disabled=false;}
  },{signal:events.signal});
  block.addEventListener('click',async event=>{
    const control=event.target.closest('button');
    if(!control||control.disabled)return;
    const data=control.dataset;
    if(!data.editComment&&!('cancelComment' in data)&&!('moreComments' in data)&&!data.socialReaction&&!data.deleteComment)return;
    control.disabled=true;
    try{
      if(data.editComment){editing=comments.find(item=>item.id===data.editComment); render(); block.querySelector('textarea').focus();}
      if('cancelComment' in data){editing=null;render();}
      if('moreComments' in data)await load(true);
      if(data.socialReaction){
        if(!ctx.userId){ctx.login();return;}
        const kind=data.socialReaction, active=control.getAttribute('aria-pressed')!=='true';
        const result=await request(url+'/reaction',{method:'PUT',body:{kind,active},signal:events.signal});
        Object.assign(social,result);
        control.textContent=kind==='like'?'좋아요 '+social.likes:social.saved?'저장됨':'저장';
        control.setAttribute('aria-pressed',String(kind==='like'?social.liked:social.saved));
      }
      if(data.deleteComment&&window.confirm('이 댓글을 삭제할까요?')){
        await request(url+'/comments/'+data.deleteComment,{method:'PUT',body:{action:'delete'},signal:events.signal});
        editing=null;await load(false);
      }
    }catch(error){if(!events.signal.aborted)message(error.message);}
    finally{control.disabled=false;}
  },{signal:events.signal});
  void load(false).catch(()=>{block.hidden=true;});
  return ()=>events.abort();
}
