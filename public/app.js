'use strict';
const workspace=document.querySelector('#workspace'), viewport=document.querySelector('#viewport'), empty=document.querySelector('#empty'), error=document.querySelector('#error');
const windows=new Map();
const muteAll=document.querySelector('#muteAll'),muteNotice=document.querySelector('#muteNotice');
let serial=0,z=0,allMuted=false;
const lucideNames={
  mixer:'SlidersHorizontal', reload:'RotateCw', sound:'Volume2', muted:'VolumeX',
  add:'Plus', save:'Save', expand:'Maximize', collapse:'Minimize', ratio:'Ratio',
  lock:'Lock', unlock:'LockOpen', external:'ExternalLink', close:'X', check:'Check', menu:'Menu'
};
const fallbackIcons= {
  mixer:'<path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  reload:'<path d="M20 11a8 8 0 1 0-2 7M20 5v6h-6"/>',
  sound:'<path d="M3 9v6h4l5 4V5L7 9H3Zm12 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  muted:'<path d="M3 9v6h4l5 4V5L7 9H3Zm13 1 5 5m0-5-5 5"/>',
  add:'<path d="M12 5v14M5 12h14"/>',save:'<path d="M5 3h12l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',collapse:'<path d="M3 8h5V3m8 0v5h5M8 21v-5H3m13 5v-5h5"/>',ratio:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15l10-6"/>',lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/>',unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0"/>',external:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M8 8h13"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>',check:'<path d="M5 12l4 4L19 6"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>'
};
function renderIcon(element) {
  const name=element.dataset.icon;
  const icon=window.lucide?.icons[lucideNames[name]];
  if(icon) {
    const svg=window.lucide.createElement(icon);
    svg.setAttribute('aria-hidden','true');
    element.replaceChildren(svg);
    return;
  }
  element.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+fallbackIcons[name]+'</svg>';
}
document.querySelector('#lucideScript').addEventListener('load',()=> {
  document.querySelectorAll('[data-icon]').forEach(renderIcon);
});
function actionIcon(element,name,label) {
  element.dataset.icon=name;
  renderIcon(element);
  element.classList.add('inline-flex','items-center','justify-center','[&_svg]:size-4','transition-colors','duration-150');
  actionLabel(element,label)
}
function actionLabel(element,label) {
  element.setAttribute('aria-label',label);
  element.dataset.tooltip=label;
  element.removeAttribute('title');
  if(typeof refreshTooltip==='function')refreshTooltip(element)
}
function decorateWindow(w) {
  actionIcon(w.el.querySelector('.ratio-toggle'),'ratio',w.ratioLocked?'比率ロックを解除':'現在の比率をロック');
  actionIcon(w.el.querySelector('.geometry-toggle'),w.geometryLocked?'lock':'unlock',w.geometryLocked?'位置・サイズの固定を解除':'位置・サイズを固定');
  actionIcon(w.el.querySelector('.reload'),'reload','ウィンドウを再読み込み');
  actionIcon(w.el.querySelector('.window-bar a'),'external','元のページを開く');
  actionIcon(w.el.querySelector('.close'),'close','ウィンドウを閉じる');
  actionIcon(w.sizePanel.querySelector('button[type="submit"]'),'check','サイズを適用');
  actionIcon(w.sizePanel.querySelector('.size-close'),'close','サイズ設定を閉じる');
  actionLabel(w.dim,'サイズ・比率を設定');
  actionLabel(w.el.querySelector('.resize-handle'),'ドラッグ、または矢印キーでサイズ変更')
}
const LAYOUT_KEY='stream-desk-layout-v1';
const closedTwitch=new Map();
function windowState({url,x,y,width,height,ratioLocked,ratio,geometryLocked}) {
  return {url,x,y,width,height,ratioLocked,ratio,geometryLocked};
}
const SAVE_DELAY_MS=5000;
let restoring=false,saveTimer,savePending=false;
function saveLayout() {
  if(restoring)return;
  clearTimeout(saveTimer);
  try {
    localStorage.setItem(LAYOUT_KEY,JSON.stringify( {
      version:1,
      windows:[...windows.values()].sort((a,b)=>Number(a.el.style.zIndex)-Number(b.el.style.zIndex)).map(windowState),
      closedTwitch:[...closedTwitch.values()]
    }));
    savePending=false;
    return true
  }
  catch {
    error.textContent='このブラウザに保存できません。ブラウザの保存設定をご確認ください。';
    return false
  }
}
function scheduleSave() {
  if(restoring)return;
  savePending=true;
  if(document.body.classList.contains('dragging'))return;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(saveLayout,SAVE_DELAY_MS);
}
function flushPendingSave() {
  if(savePending)saveLayout();
}
function constrainGeometry(w,rect,resize=false) {
  const vw=Math.max(1,viewport.clientWidth),vh=Math.max(1,viewport.clientHeight);
  const minWidth=Math.min(w.minWidth,vw),minHeight=Math.min(w.minHeight,vh);
  if(w.ratioLocked&&Number.isFinite(w.ratio)&&w.ratio>0) {
    const ratio=w.ratio;
    rect.x=Math.max(0,Math.min(rect.x,vw-1));
    rect.y=Math.max(0,Math.min(rect.y,vh-1));
    const maxWidth=resize?Math.min(vw-rect.x,(vh-rect.y)*ratio):Math.min(vw,vh*ratio);
    const minRatioWidth=Math.min(maxWidth,Math.max(minWidth,minHeight*ratio));
    rect.width=Math.max(minRatioWidth,Math.min(rect.width,maxWidth));
    rect.height=rect.width/ratio;
    rect.x=Math.max(0,Math.min(rect.x,vw-rect.width));
    rect.y=Math.max(0,Math.min(rect.y,vh-rect.height));
    return rect;
  }
  if(resize) {
    rect.x=Math.max(0,Math.min(rect.x,vw-minWidth));
    rect.y=Math.max(0,Math.min(rect.y,vh-minHeight));
    rect.width=Math.max(minWidth,Math.min(rect.width,vw-rect.x));
    rect.height=Math.max(minHeight,Math.min(rect.height,vh-rect.y));
  }
  else {
    rect.width=Math.max(minWidth,Math.min(rect.width,vw));
    rect.height=Math.max(minHeight,Math.min(rect.height,vh));
    rect.x=Math.max(0,Math.min(rect.x,vw-rect.width));
    rect.y=Math.max(0,Math.min(rect.y,vh-rect.height));
  }
  return rect;
}
function parseURL(raw) {
  let url;
  try {
    url=new URL(raw.trim())
  }
  catch {
    throw Error('https:// または http:// で始まるURLを入力してください。')
  }
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('通常のWebページのURLを入力してください。');
  if(location.protocol==='https:'&&url.protocol==='http:')throw Error('この画面では https:// のページを追加してください。');
  const host=url.hostname.toLowerCase().replace(/^www\./,''), parts=url.pathname.split('/').filter(Boolean);
  let type='web',title=host,src=url.href;
  if(['youtube.com','m.youtube.com','youtu.be','youtube-nocookie.com'].includes(host)) {
    type='youtube';
    let id=host==='youtu.be'?parts[0]:url.searchParams.get('v');
    if(['live','shorts','embed'].includes(parts[0]))id=parts[1];
    if(!id||! /^[\w-]{11}$/.test(id))throw Error('YouTubeは動画・ライブ配信のURLを指定してください。チャンネルのURLには対応していません。');
    const embed=new URL('https://www.youtube.com/embed/'+id);
    embed.searchParams.set('autoplay','0');
    embed.searchParams.set('playsinline','1');
    const time=url.searchParams.get('t')||url.searchParams.get('start');
    if(time) {
      const m=time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
      const seconds=/^\d+$/.test(time)?Number(time):m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;
      embed.searchParams.set('start',String(seconds))
    }
    src=embed.href;
    title='YouTube · '+id;
  }
  else if(['twitch.tv','m.twitch.tv','player.twitch.tv','clips.twitch.tv'].includes(host)) {
    type='twitch';
    let embed=new URL('https://player.twitch.tv/');
    if(host==='clips.twitch.tv') {
      const clip=parts[0]==='embed'?url.searchParams.get('clip'):parts[0];
      if(!clip)throw Error('TwitchクリップのURLを確認してください。');
      embed=new URL('https://clips.twitch.tv/embed');
      embed.searchParams.set('clip',clip);
      title='Twitch · '+clip
    }
    else if(parts[1]==='clip'&&parts[2]) {
      embed=new URL('https://clips.twitch.tv/embed');
      embed.searchParams.set('clip',parts[2]);
      title='Twitch · '+parts[2]
    }
    else if(parts[0]==='videos'&&/^\d+$/.test(parts[1]||'')) {
      embed.searchParams.set('video','v'+parts[1]);
      title='Twitch · '+parts[1]
    }
    else  {
      const video=url.searchParams.get('video'),channel=host==='player.twitch.tv'?url.searchParams.get('channel'):parts[0];
      if(video&&/^v?\d+$/.test(video)) {
        embed.searchParams.set('video',video.startsWith('v')?video:'v'+video);
        title='Twitch · '+video
      }
      else {
        if(!channel||!/^[a-zA-Z0-9_]+$/.test(channel)||['directory','downloads','settings','videos','search'].includes(channel))throw Error('Twitchは配信チャンネル・動画・クリップのURLを指定してください。');
        embed.searchParams.set('channel',channel);
        title='Twitch · '+channel
      }
    }
    const parents=new Set([location.hostname]);
    for(const ancestor of Array.from(location.ancestorOrigins||[])) {
      try {
        parents.add(new URL(ancestor).hostname)
      }
      catch {
      }
    }
    for(const parent of parents)embed.searchParams.append('parent',parent);
    embed.searchParams.set('autoplay','false');
    src=embed.href;
  }
  return  {
    url:url.href,src,title,type
  };
}
function focusWindow(w) {
  w.el.style.zIndex=String(++z);
  for(const v of windows.values())v.el.classList.toggle('active',v===w);
  scheduleSave()
}
function extents() {
  workspace.style.width=viewport.clientWidth+'px';
  workspace.style.height=viewport.clientHeight+'px';
  empty.hidden=windows.size>0;
  empty.style.display=windows.size?'none':'flex';
  document.querySelector('#count').textContent=windows.size+' ウィンドウ'
}
const SNAP_DISTANCE=12;
function nearestSnap(value,targets,min=0) {
  let result=value,distance=SNAP_DISTANCE+1;
  for(const target of targets) {
    const delta=Math.abs(target-value);
    if(target>=min&&delta<=SNAP_DISTANCE&&delta<distance) {
      result=target;
      distance=delta
    }
  }
  return result;
}
function snapGeometry(w,rect,resize) {
  const horizontal=[],vertical=[];
  for(const other of windows.values()) {
    if(other===w)continue;
    if(rect.y<=other.y+other.height+SNAP_DISTANCE&&rect.y+rect.height>=other.y-SNAP_DISTANCE) {
      for(const edge of [other.x,other.x+other.width]) {
        horizontal.push(resize?edge-rect.x:edge);
        if(!resize)horizontal.push(edge-rect.width);
      }
    }
    if(rect.x<=other.x+other.width+SNAP_DISTANCE&&rect.x+rect.width>=other.x-SNAP_DISTANCE) {
      for(const edge of [other.y,other.y+other.height]) {
        vertical.push(resize?edge-rect.y:edge);
        if(!resize)vertical.push(edge-rect.height);
      }
    }
  }
  if(resize) {
    rect.width=nearestSnap(rect.width,horizontal,w.minWidth);
    rect.height=nearestSnap(rect.height,vertical,w.minHeight)
  }
  else {
    rect.x=nearestSnap(rect.x,horizontal);
    rect.y=nearestSnap(rect.y,vertical)
  }
  return rect;
}
function updateGeometry(w,rect,resize,bypass) {
  if(w.geometryLocked)return;
  if(resize&&w.ratioLocked&&rect.width===w.width)rect.width=rect.height*w.ratio;
  rect=constrainGeometry(w,rect,resize);
  const beforeWidth=rect.width,beforeHeight=rect.height;
  if(!bypass)rect=snapGeometry(w,rect,resize);
  if(resize&&w.ratioLocked&&rect.width===beforeWidth&&rect.height!==beforeHeight)rect.width=rect.height*w.ratio;
  Object.assign(w,constrainGeometry(w,rect,resize));
  apply(w)
}
function apply(w) {
  Object.assign(w,constrainGeometry(w, {
    x:w.x,y:w.y,width:w.width,height:w.height,ratioLocked:w.ratioLocked,ratio:w.ratio,geometryLocked:w.geometryLocked
  }));
  Object.assign(w.el.style, {
    left:w.x+'px',top:w.y+'px',width:w.width+'px',height:w.height+'px'
  });
  w.dim.textContent=Math.round(w.width)+' × '+Math.round(w.height);
  w.presets.classList.toggle('absolute',w.width<460);
  for(const button of w.presetButtons) {
    button.setAttribute('aria-pressed',String(w.width===Number(button.dataset.width)&&w.height===Number(button.dataset.height)));
  }
  if(w.type==='twitch') {
    const width=Math.max(1,w.width-2),height=Math.max(1,w.height-2),scale=Math.min(1,width/400,height/300),frame=w.el.querySelector('iframe');
    frame.style.width=width/scale+'px';
    frame.style.height=height/scale+'px';
    frame.style.transformOrigin='top left';
    frame.style.transform='scale('+scale+')'
  }
  extents();
  scheduleSave()
}
function closeWindow(w) {
  if(w.type==='twitch')closedTwitch.set(w.src,windowState(w));
  w.el.remove();
  windows.delete(w.id);
  w.volumeRow.remove();
  volumeEmpty.hidden=windows.size>0;
  updateMuteNotice();
  extents();
  scheduleSave()
}
function drag(w,handle,resize) {
  handle.addEventListener('pointerdown',e=> {
    if(w.geometryLocked||e.button!==0||(!resize&&e.target.closest('button,a,input,label,form')))return;
    e.preventDefault();
    focusWindow(w);
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add('dragging');
    clearTimeout(saveTimer);
    w.el.classList.add('is-interacting');
    const start= {
      px:e.clientX,py:e.clientY,x:w.x,y:w.y,width:w.width,height:w.height
    };
    const move=e=> {
      const dx=e.clientX-start.px,dy=e.clientY-start.py;
      const rect= {
        x:start.x,y:start.y,width:start.width,height:start.height
      };
      if(resize) {
        rect.width=Math.max(w.minWidth,start.width+dx);
        rect.height=Math.max(w.minHeight,start.height+dy);
        if(w.ratioLocked) {
          rect.width=Math.abs(dx/start.width)>=Math.abs(dy/start.height)?start.width+dx:(start.height+dy)*w.ratio;
          rect.height=rect.width/w.ratio
        }
      }
      else {
        rect.x=Math.max(0,start.x+dx);
        rect.y=Math.max(0,start.y+dy)
      }
      updateGeometry(w,rect,resize,e.altKey)
    };
    const end=()=> {
      document.body.classList.remove('dragging');
      if(savePending)scheduleSave();
      w.el.classList.remove('is-interacting');
      handle.removeEventListener('pointermove',move);
      handle.removeEventListener('pointerup',end);
      handle.removeEventListener('pointercancel',end);
      handle.removeEventListener('lostpointercapture',end)
    };
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',end);
    handle.addEventListener('pointercancel',end);
    handle.addEventListener('lostpointercapture',end)
  });
  handle.addEventListener('keydown',e=> {
    if(w.geometryLocked||e.target!==handle||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
    e.preventDefault();
    focusWindow(w);
    const step=e.shiftKey?40:10,dx=e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0,dy=e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0;
    const rect= {
      x:w.x,y:w.y,width:w.width,height:w.height
    };
    if(resize) {
      rect.width=Math.max(w.minWidth,w.width+dx);
      rect.height=Math.max(w.minHeight,w.height+dy)
    }
    else {
      rect.x=Math.max(0,w.x+dx);
      rect.y=Math.max(0,w.y+dy)
    }
    updateGeometry(w,rect,resize,e.altKey)
  })
}
function closeSizeControls(w) {
  if(!w.sizePanel)return;
  w.sizePanel.hidden=true;
  w.el.classList.remove('size-editing');
  w.dim.setAttribute('aria-expanded','false')
}
function syncWindowLocks(w) {
  const ratioButton=w.el.querySelector('.ratio-toggle'),fixedButton=w.el.querySelector('.geometry-toggle');
  ratioButton.setAttribute('aria-pressed',String(w.ratioLocked));
  actionIcon(ratioButton,'ratio',w.ratioLocked?'比率ロックを解除':'現在の比率をロック');
  fixedButton.setAttribute('aria-pressed',String(w.geometryLocked));
  actionIcon(fixedButton,w.geometryLocked?'lock':'unlock',w.geometryLocked?'位置・サイズの固定を解除':'位置・サイズを固定');
  w.el.classList.toggle('geometry-locked',w.geometryLocked);
  const resize=w.el.querySelector('.resize-handle');
  resize.disabled=w.geometryLocked;
  for(const button of w.presetButtons)button.disabled=w.geometryLocked;
  if(w.sizePanel) {
    w.sizePanel.elements.locked.checked=w.ratioLocked;
    w.sizePanel.elements.width.disabled=w.geometryLocked;
    w.sizePanel.elements.height.disabled=w.geometryLocked;
    w.sizePanel.querySelector('button[type="submit"]').disabled=w.geometryLocked;
    w.sizePanel.querySelector('.size-message').textContent=w.geometryLocked?'位置・サイズを固定中':'';
  }
}
function setRatioLock(w,locked) {
  w.ratioLocked=locked;
  if(locked)w.ratio=w.width/w.height;
  if(w.sizePanel) {
    w.sizePanel.elements.width.value=String(Math.round(w.width*100)/100);
    w.sizePanel.elements.height.value=String(Math.round(w.height*100)/100)
  }
  syncWindowLocks(w);
  scheduleSave();
}
const videoSizes=[
  ['横長 16:9',[[480,270],[640,360],[854,480],[960,540],[1280,720],[1600,900],[1920,1080]]],
  ['標準 4:3',[[640,480],[800,600],[1024,768]]],
  ['縦長 9:16',[[360,640],[540,960],[720,1280],[1080,1920]]],
  ['正方形 1:1',[[480,480],[720,720],[1080,1080]]]
];
function setupSizeControls(w) {
  w.presetButtons=[];
  w.presets=document.createElement('div');
  w.presets.className='top-full right-1 flex shrink-0 gap-1 rounded-b bg-zinc-900/95 p-0.5 tabular-nums';
  function addPreset(container,[width,height]) {
    const button=document.createElement('button');
    button.type='button';
    button.className='h-6 rounded border border-zinc-700 px-1.5 text-zinc-200 enabled:hover:bg-zinc-700 aria-pressed:bg-emerald-900 aria-pressed:text-emerald-300 disabled:opacity-45';
    button.textContent=height+'p';
    button.dataset.width=width;
    button.dataset.height=height;
    actionLabel(button,height+'p（'+width+'×'+height+' px）に変更');
    button.addEventListener('click',()=> {
      if(w.geometryLocked)return;
      closeSizeControls(w);
      w.ratio=width/height;
      // Fit the selected aspect ratio without changing the user's lock setting.
      const bounds=constrainGeometry({...w,ratioLocked:true},{x:w.x,y:w.y,width,height});
      Object.assign(w,bounds);
      apply(w);
      if(container!==w.presets)w.dim.focus();
    });
    w.presetButtons.push(button);
    container.append(button);
  }
  for(const size of [[640,360],[960,540]])addPreset(w.presets,size);
  w.dim.before(w.presets);
  const panel=document.createElement('form');
  panel.className='absolute inset-x-0 top-7 z-4 max-h-[calc(100%_-_1.75rem)] overflow-y-auto overscroll-contain flex flex-col [&>*]:shrink-0 gap-2 border-b p-2.5 text-xs [&_:disabled]:opacity-45 bg-zinc-900/95 border-zinc-700 backdrop-blur-md accent-emerald-400';
  panel.hidden=true;
  panel.innerHTML=`<div class="flex items-center gap-1 [&_label]:flex [&_label]:min-w-0 [&_label]:items-center [&_label]:gap-1
      [&_input]:min-w-0 [&_input]:w-full [&_input]:rounded [&_input]:border [&_input]:border-zinc-700
      [&_input]:bg-zinc-950 [&_input]:p-1">
      <label>幅 <input name="width" type="number" min="1" step="any" required aria-label="幅（px）"></label><span>×</span>
      <label>高さ <input name="height" type="number" min="1" step="any" required aria-label="高さ（px）"></label><span>px</span>
    </div>
      <label class="flex items-center gap-1.5"><input name="locked" type="checkbox"> 比率をロック</label>
    <div class="flex items-center gap-1 [&_button]:size-6 [&_button]:rounded [&_button:hover]:bg-zinc-700"><span class="size-message flex-1 text-emerald-200" role="status"></span><button type="submit">適用</button><button type="button" class="size-close" aria-label="サイズ設定を閉じる">×</button>
    </div>`;
  for(const [label,sizes] of videoSizes) {
    const row=document.createElement('div');
    row.className='flex flex-wrap items-center gap-1 border-t border-zinc-700 pt-2 tabular-nums';
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    const heading=document.createElement('span');
    heading.className='w-20 font-medium text-zinc-300';
    heading.textContent=label;
    row.append(heading);
    for(const size of sizes)addPreset(row,size);
    panel.append(row);
  }
  w.el.append(panel);
  w.sizePanel=panel;
  w.el.querySelector('.ratio-toggle').addEventListener('click',()=>setRatioLock(w,!w.ratioLocked));
  w.el.querySelector('.geometry-toggle').addEventListener('click',()=> {
    w.geometryLocked=!w.geometryLocked;
    syncWindowLocks(w);
    scheduleSave()
  });
  syncWindowLocks(w);
  const width=panel.elements.width,height=panel.elements.height,locked=panel.elements.locked;
  let axis='width';
  w.dim.addEventListener('click',()=> {
    if(!panel.hidden) {
      closeSizeControls(w);
      return
    }
    for(const other of windows.values())closeSizeControls(other);
    width.value=String(Math.round(w.width*100)/100);
    height.value=String(Math.round(w.height*100)/100);
    locked.checked=w.ratioLocked;
    panel.querySelector('.size-message').textContent=w.geometryLocked?'位置・サイズを固定中':'';
    panel.hidden=false;
    panel.scrollTop=0;
    w.el.classList.add('size-editing');
    w.dim.setAttribute('aria-expanded','true');
    width.focus();
    width.select()
  });
  for(const [field,name,other] of [[width,'width',height],[height,'height',width]])field.addEventListener('input',()=> {
    axis=name;
    if(w.ratioLocked&&Number(field.value)>0)other.value=String(Math.round((name==='width'?Number(field.value)/w.ratio:Number(field.value)*w.ratio)*100)/100)
  });
  locked.addEventListener('change',()=>setRatioLock(w,locked.checked));
  panel.addEventListener('submit',event=> {
    event.preventDefault();
    if(w.geometryLocked)return;
    const requestedWidth=Number(width.value),requestedHeight=Number(height.value);
    if(!Number.isFinite(requestedWidth)||!Number.isFinite(requestedHeight)||requestedWidth<=0||requestedHeight<=0)return;
    const rect= {
      x:w.x,y:w.y,width:requestedWidth,height:requestedHeight
    };
    if(w.ratioLocked)rect.width=axis==='height'?requestedHeight*w.ratio:requestedWidth;
    Object.assign(w,constrainGeometry(w,rect));
    apply(w);
    width.value=String(Math.round(w.width*100)/100);
    height.value=String(Math.round(w.height*100)/100);
    panel.querySelector('.size-message').textContent=Math.abs(w.width-requestedWidth)>.1||Math.abs(w.height-requestedHeight)>.1?'表示範囲に調整':'適用しました';
  });
  panel.querySelector('.size-close').addEventListener('click',()=> {
    closeSizeControls(w);
    w.dim.focus()
  });
  panel.addEventListener('keydown',event=> {
    if(event.key==='Escape') {
      event.stopPropagation();
      closeSizeControls(w);
      w.dim.focus()
    }
  });
}
const mixer=document.querySelector('#mixer');
const volumeRows=document.querySelector('#volumeRows');
const volumeEmpty=document.querySelector('#volumeEmpty');
let masterVolume=100;
function volumeControl(title,onInput) {
  const row=document.createElement('label');
  row.className='grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 [&_span]:truncate [&:has(:disabled)_output]:text-zinc-400 items-center pt-4 text-sm font-medium';
  row.innerHTML='<span></span><output class="tabular-nums text-emerald-300"></output><input class="col-span-full w-full cursor-pointer disabled:cursor-default accent-emerald-400 disabled:opacity-40" type="range" min="0" max="100" value="100">';
  row.querySelector('span').textContent=title;
  const slider=row.querySelector('input');
  slider.setAttribute('aria-label',title);
  const output=row.querySelector('output');
  output.value='100%';
  slider.addEventListener('input',()=> {
    output.value=slider.value+'%';
    onInput(slider.valueAsNumber);
  });
  return row;
}
function setVolumeTitle(w,title) {
  const label=title?.trim()||w.title;
  const span=w.volumeRow.querySelector('span');
  span.textContent=label;
  span.title=label;
  w.volumeRow.querySelector('input').setAttribute('aria-label',label);
}
async function loadTwitchTitle(w) {
  if(w.type!=='twitch'||w.titleRequestedAt>Date.now()-60000)return;
  w.titleRequestedAt=Date.now();
  const params=new URL(w.src).searchParams;
  const query=new URLSearchParams();
  for(const key of ['channel','video','clip']) {
    if(params.has(key))query.set(key,key==='video'?params.get(key).replace(/^v/,''):params.get(key));
  }
  try {
    const response=await fetch('/twitch-title?'+query);
    if(response.ok)setVolumeTitle(w,await response.text());
  } catch {
    setVolumeTitle(w,w.title);
  }
}
function syncVolume(w,readCurrent=false) {
  const row=w.volumeRow;
  const slider=row.querySelector('input');
  const output=row.querySelector('output');
  const audio=w.interactivePlayer&&w.frame.contentDocument?.defaultView.streamDeskAudio;
  if(w.type==='youtube'&&audio) {
    audio.onTitleChange=()=>setVolumeTitle(w,audio.getTitle?.());
    audio.onTitleChange();
  }
  const media=w.type==='web'&&w.frame.contentDocument?.querySelectorAll('audio,video');
  const current=audio?.getVolume?.()??(media?.length?Math.round(media[0].volume*100):undefined);
  slider.disabled=w.muteUnavailable||!Number.isFinite(current);
  if(slider.disabled) {
    output.value=w.interactivePlayer&&!w.muteUnavailable?'読み込み中':'個別操作';
    return;
  }
  if(w.volume===undefined)w.volume=current;
  else if(readCurrent&&masterVolume>0&&current!==Math.round(w.volume*masterVolume/100)) {
    w.volume=Math.min(100,Math.round(current*100/masterVolume));
  }
  slider.value=w.volume;
  output.value=w.volume+'%';
  if(readCurrent)return;
  const level=Math.round(w.volume*masterVolume/100);
  if(audio)audio.setVolume(level);
  else media.forEach(item=>item.volume=level/100);
}
const masterRow=volumeControl('全体',value=> {
  masterVolume=value;
  for(const w of windows.values())syncVolume(w);
});
document.querySelector('#masterVolume').append(masterRow);
actionIcon(document.querySelector('#mixerToggle'),'mixer','音量調整');
actionIcon(mixer.querySelector('button'),'close','音量調整を閉じる');
mixer.addEventListener('beforetoggle',event=> {
  if(event.newState!=='open')return;
  for(const w of windows.values()) {
    syncVolume(w,true);
    loadTwitchTitle(w);
  }
});
function updateMuteNotice() {
  muteNotice.hidden=!allMuted||![...windows.values()].some(w=>w.muteUnavailable);
}
function muteMedia(w,media) {
  if(!w.mutedMedia.has(media))w.mutedMedia.set(media,media.muted);
  media.muted=true;
}
function updateWindowMute(w) {
  if(w.interactivePlayer) {
    const audio=w.frame.contentDocument&&w.frame.contentWindow.streamDeskAudio;
    if(audio) {
      audio.onChange=()=> {
        updateWindowMute(w);
        syncVolume(w);
      };
      w.muteUnavailable=!audio.setMuted(allMuted);
    }
  }
  else if(w.type==='web') {
    const embedded=w.frame.contentDocument;
    if(w.mediaDocument!==embedded) {
      w.mutedMedia.clear();
      w.mediaDocument=embedded;
    }
    w.muteUnavailable=!embedded;
    if(allMuted)embedded?.querySelectorAll('audio,video').forEach(media=>muteMedia(w,media));
    else {
      for(const [media,wasMuted] of w.mutedMedia)media.muted=wasMuted;
      w.mutedMedia.clear();
    }
  }
  updateMuteNotice();
}
function loadWindowContent(w,autoplay) {
  w.mutedMedia.clear();
  const source=new URL(w.src);
  if(w.interactivePlayer) {
    const player=new URL('player.html',location.href);
    player.searchParams.set('src',source.href);
    player.searchParams.set('muted',allMuted?'1':'0');
    if(autoplay)player.searchParams.set('autoplay','1');
    w.frame.src=player.href;
    return;
  }
  if(w.type==='twitch') {
    source.searchParams.set('muted',String(allMuted));
    source.searchParams.set('autoplay',String(autoplay));
  }
  w.frame.src=source.href;
}
function addWindow(raw,saved) {
  const data=parseURL(raw), id=String(++serial);
  const minWidth=data.type==='twitch'?402:280,minHeight=data.type==='twitch'?302:194;
  const width=640,height=360;
  const el=document.createElement('section');
  el.className='window group absolute overflow-hidden border bg-black rounded-lg border-zinc-700 shadow-lg [&.active]:border-emerald-400 [&.active]:ring-1 [&.active]:ring-emerald-400/30';
  el.setAttribute('aria-label',data.title);
  el.innerHTML=`<div class="window-bar absolute inset-x-0 top-0 z-3 flex h-7 items-center gap-1 px-1 text-xs select-none touch-none
      cursor-grab active:cursor-grabbing group-[.geometry-locked]:cursor-default opacity-0
      pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto
      group-[.is-interacting]:opacity-100 group-[.is-interacting]:pointer-events-auto
      group-[.size-editing]:opacity-100 group-[.size-editing]:pointer-events-auto focus-within:opacity-100
      focus-within:pointer-events-auto pointer-coarse:group-[.active]:opacity-100
      pointer-coarse:group-[.active]:pointer-events-auto [&>:is(button,a)]:shrink-0
      [&>:is(button,a)]:rounded [&>:is(button,a):hover]:bg-zinc-700 [&>.inline-flex]:size-6
      [&_svg]:size-3.5 [&>[aria-pressed=true]]:text-emerald-300 [&>[aria-pressed=true]]:bg-emerald-900
      bg-zinc-900/95 backdrop-blur-md transition-opacity duration-150 motion-reduce:transition-none" tabindex="0" title="ドラッグ、または矢印キーで移動">
    <span class="platform shrink-0 rounded px-1 font-semibold [&.youtube]:bg-red-950 [&.youtube]:text-red-200
      [&.twitch]:bg-purple-950 [&.twitch]:text-purple-200 [&.web]:bg-emerald-950 [&.web]:text-emerald-200"></span>
    <span class="window-title flex-1 min-w-0 truncate text-zinc-200"></span>
    <button type="button" class="dimensions whitespace-nowrap border border-zinc-600 px-1 py-0.5 text-zinc-300 aria-expanded:text-emerald-300 tabular-nums" aria-label="ウィンドウサイズを設定" aria-expanded="false" title="サイズ・比率を設定"></button>
    <button type="button" class="ratio-toggle" aria-pressed="false" title="現在の比率をロック">比率</button>
    <button type="button" class="geometry-toggle" aria-pressed="false" title="位置・サイズを固定">固定</button>
    <button type="button" class="reload">再読み込み</button>
    <a target="_blank" rel="noopener noreferrer" title="元のページを開く" aria-label="元のページを開く">開く</a>
    <button class="close" title="閉じる" aria-label="閉じる">×</button>
  </div>
  <div class="window-body absolute inset-0"></div>
  <button class="resize-handle absolute bottom-0 right-0 z-2 size-[18px] pointer-coarse:size-7 touch-none
      cursor-nwse-resize! rounded-tl bg-zinc-800/80 disabled:hidden after:absolute after:bottom-1
      after:right-1 after:size-2 after:border-r-2 after:border-b-2 after:border-emerald-200" title="ドラッグ、または矢印キーでサイズ変更" aria-label="サイズ変更"></button>`;
  el.querySelector('.platform').textContent=data.type==='youtube'?'YT':data.type==='twitch'?'TW':'WEB';
  el.querySelector('.platform').classList.add(data.type);
  el.querySelector('.window-title').textContent=data.title;
  el.querySelector('a').href=data.url;
  const frame=document.createElement('iframe');
  frame.className='block size-full border-0 bg-zinc-950';
  frame.title=data.title;
  frame.allow='autoplay; fullscreen; picture-in-picture; encrypted-media';
  frame.allowFullscreen=true;
  frame.referrerPolicy='strict-origin-when-cross-origin';
  if(data.type==='web')frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox');
  el.querySelector('.window-body').append(frame);
  const n=windows.size;
  const w= {
    ...data,id,el,minWidth,minHeight,width,height,x:4+(n%6)*24,y:4+(n%6)*24,geometryLocked:saved?.geometryLocked===true,ratioLocked:!saved,ratio:width/height,dim:el.querySelector('.dimensions')
  };
  w.frame=frame;
  w.interactivePlayer=data.type==='youtube'||(data.type==='twitch'&&data.src.startsWith('https://player.twitch.tv/'));
  w.muteUnavailable=!w.interactivePlayer&&(data.type==='twitch'||new URL(data.src).origin!==location.origin);
  w.mutedMedia=new Map();
  w.volumeRow=volumeControl(w.title,value=> {
    w.volume=value;
    syncVolume(w);
  });
  volumeRows.append(w.volumeRow);
  if(mixer.matches(':popover-open'))loadTwitchTitle(w);
  volumeEmpty.hidden=true;
  frame.addEventListener('load',()=> {
    updateWindowMute(w);
    syncVolume(w);
    if(w.type==='web')frame.contentDocument?.addEventListener('play',event=> {
      if(allMuted&&event.target.matches?.('audio,video'))muteMedia(w,event.target);
      syncVolume(w);
    },true);
  });
  if(saved)for(const key of ['x','y','width','height'])if(Number.isFinite(saved[key])&&(key==='x'||key==='y'||saved[key]>0))w[key]=saved[key];
  if(saved?.ratioLocked===true) {
    w.ratioLocked=true;
    w.ratio=Number.isFinite(saved.ratio)&&saved.ratio>0?saved.ratio:w.width/w.height
  }
  if(w.type==='twitch')closedTwitch.delete(w.src);
  windows.set(id,w);
  loadWindowContent(w,!restoring);
  workspace.append(el);
  setupSizeControls(w);
  el.querySelector('.reload').addEventListener('click',()=>loadWindowContent(w,true));
  el.querySelector('.close').addEventListener('click',()=>closeWindow(w));
  el.addEventListener('pointerdown',()=>focusWindow(w));
  drag(w,el.querySelector('.window-bar'),false);
  drag(w,el.querySelector('.resize-handle'),true);
  decorateWindow(w);
  apply(w);
  focusWindow(w);
  return  {
    id,type:w.type,url:w.url
  };
}
document.querySelector('#addForm').addEventListener('submit',e=> {
  e.preventDefault();
  try {
    addWindow(document.querySelector('#url').value);
    error.textContent='';
    document.querySelector('#url').value='';
    document.querySelector('#url').focus()
  }
  catch(err) {
    error.textContent=err.message
  }
});
document.querySelector('#fullscreen').addEventListener('click',async()=> {
  try {
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen()
  }
  catch {
    error.textContent='全画面表示が利用できません。ブラウザの全画面表示をご利用ください。'
  }
});
document.addEventListener('fullscreenchange',()=> {
  actionIcon(document.querySelector('#fullscreen'),document.fullscreenElement?'collapse':'expand',document.fullscreenElement?'全画面を終了':'全画面表示')
});
muteAll.addEventListener('click',()=> {
  allMuted=!allMuted;
  masterRow.querySelector('span').textContent=allMuted?'全体（ミュート中）':'全体';
  muteAll.setAttribute('aria-pressed',String(allMuted));
  actionIcon(muteAll,allMuted?'muted':'sound','すべてミュート');
  for(const w of windows.values())updateWindowMute(w);
  updateMuteNotice();
});
new ResizeObserver(()=> {
  for(const w of windows.values())apply(w);
  extents()
}).observe(viewport);
if(document.modelContext?.registerTool) {
  const lifecycle=new AbortController();
  window.addEventListener('pagehide',()=>lifecycle.abort(), {
    once:true
  });
  try {
    Promise.resolve(document.modelContext.registerTool( {
      name:'add_stream_windows',description:'URLから配信またはWebページのウィンドウを追加する',inputSchema: {
        type:'object',properties: {
          urls: {
            type:'array',items: {
              type:'string'
            },minItems:1,maxItems:20
          }
        },required:['urls'],additionalProperties:false
      },annotations: {
        readOnlyHint:false,untrustedContentHint:true
      },execute(input) {
        if(!input||!Array.isArray(input.urls)||input.urls.length<1||input.urls.length>20||input.urls.some(url=>typeof url!=='string'))throw Error('urlsには1〜20件のURLを指定してください。');
        input.urls.forEach(parseURL);
        return  {
          windows:input.urls.map(url=>addWindow(url))
        }
      }
    }, {
      signal:lifecycle.signal
    })).catch(()=> {
    })
  }
  catch {
  }
}
const menuToggle=document.querySelector('#menuToggle'),sidebar=document.querySelector('#sidebar');
const twitchHistory=document.querySelector('#twitchHistory');
twitchHistory.addEventListener('beforetoggle',event=> {
  if(event.newState!=='open')return;
  const list=twitchHistory.querySelector('div');
  list.replaceChildren();
  const entries=new Map(closedTwitch);
  for(const w of windows.values())if(w.type==='twitch')entries.set(w.src,w);
  if(!entries.size)list.textContent='Twitchの履歴はありません。';
  for(const item of [...entries.values()].reverse()) {
    const button=document.createElement('button');
    button.type='button';
    button.className='flex w-full items-center justify-between gap-3 rounded-md p-2 hover:bg-zinc-700';
    const name=document.createElement('span');
    name.className='truncate';
    name.textContent=parseURL(item.url).title;
    const action=document.createElement('span');
    action.className='shrink-0 text-xs text-emerald-300';
    action.textContent=item.el?'手前に表示':'再度開く';
    button.append(name,action);
    button.addEventListener('click',()=> {
      if(item.el)focusWindow(item);
      else addWindow(item.url,item);
      setSidebar(false);
    });
    list.append(button);
  }
});
function setSidebar(open) {
  if(!open) {
    mixer.hidePopover();
    twitchHistory.hidePopover();
  }
  sidebar.inert=!open;
  menuToggle.setAttribute('aria-expanded',String(open));
  actionIcon(menuToggle,open?'close':'menu',open?'メニューを閉じる':'メニューを開く');
}
menuToggle.addEventListener('click',()=> {
  const open=sidebar.inert;
  setSidebar(open);
  if(open)document.querySelector('#url').focus();
  else menuToggle.focus();
});
document.addEventListener('keydown',event=> {
  if(event.key==='Escape'&&!sidebar.inert&&!document.querySelector(':popover-open')) {
    event.preventDefault();
    setSidebar(false);
    menuToggle.focus();
  }
});
function restoreLayout() {
  let saved,migrate;
  try {
    const stored=localStorage.getItem(LAYOUT_KEY);
    migrate=stored===null;
    saved=JSON.parse(stored??sessionStorage.getItem(LAYOUT_KEY))
  }
  catch {
    error.textContent='保存済みのレイアウトを読み込めませんでした。';
    return
  }
  if(!saved||saved.version!==1||!Array.isArray(saved.windows))return;
  restoring=true;
  let skipped=0;
  if(Array.isArray(saved.closedTwitch))for(const item of saved.closedTwitch) {
    try {
      const data=parseURL(item.url);
      if(data.type==='twitch')closedTwitch.set(data.src,windowState(item));
    }
    catch {
      skipped++
    }
  }
  for(const item of saved.windows) {
    try {
      if(!item||typeof item.url!=='string')throw Error();
      addWindow(item.url,item)
    }
    catch {
      skipped++
    }
  }
  restoring=false;
  if(skipped)error.textContent='一部のウィンドウを復元できませんでした。';
  if(migrate&&!skipped&&saveLayout())sessionStorage.removeItem(LAYOUT_KEY);
}
restoreLayout();
window.addEventListener('pagehide',flushPendingSave);
document.addEventListener('visibilitychange',()=> {
  if(document.visibilityState==='hidden')flushPendingSave()
});
function clearWindowFocus() {
  for(const w of windows.values()) {
    w.el.classList.remove('active');
    closeSizeControls(w)
  }
  const focused=document.activeElement;
  if(focused?.closest?.('.window'))focused.blur();
}
viewport.addEventListener('pointerdown',event=> {
  if(!event.target.closest('.window'))clearWindowFocus()
});
let saveFeedbackTimer;
document.querySelector('#saveLayout').addEventListener('click',()=> {
  const button=document.querySelector('#saveLayout');
  clearTimeout(saveFeedbackTimer);
  if(saveLayout()) {
    error.textContent='';
    actionIcon(button,'check','保存しました');
    document.querySelector('#actionStatus').textContent='このブラウザに保存しました';
    saveFeedbackTimer=setTimeout(()=> {
      actionIcon(button,'save','このブラウザに保存')
    },1800)
  }
  else {
    actionIcon(button,'save','このブラウザに保存')
  }
});
actionIcon(document.querySelector('#addForm button'),'add','URLを追加');
actionIcon(muteAll,'sound','すべてミュート');
actionIcon(document.querySelector('#saveLayout'),'save','このブラウザに保存');
actionIcon(document.querySelector('#fullscreen'),'expand','全画面表示');
actionIcon(menuToggle,'menu','メニューを開く');
var tooltipElement,tooltipTarget;
function refreshTooltip(element) {
  if(tooltipElement&&tooltipTarget===element) {
    tooltipElement.textContent=element.dataset.tooltip;
    positionTooltip(element)
  }
}
function positionTooltip(element) {
  const rect=element.getBoundingClientRect();
  const gap=6;
  tooltipElement.style.left='0px';
  tooltipElement.style.top='0px';
  const size=tooltipElement.getBoundingClientRect();
  const left=Math.max(6,Math.min(window.innerWidth-size.width-6,rect.left+(rect.width-size.width)/2));
  const top=rect.bottom+size.height+gap<window.innerHeight?rect.bottom+gap:Math.max(6,rect.top-size.height-gap);
  tooltipElement.style.left=left+'px';
  tooltipElement.style.top=top+'px'
}
function hideTooltip() {
  if(tooltipElement) {
    tooltipElement.hidden=true;
    if(tooltipTarget)tooltipTarget.removeAttribute('aria-describedby');
    tooltipTarget=null
  }
}
function showTooltip(element) {
  hideTooltip();
  if(!element||element.disabled)return;
  if(!tooltipElement) {
    tooltipElement=document.createElement('div');
    tooltipElement.className='fixed z-[2147483647] pointer-events-none max-w-[calc(100vw-12px)] rounded border border-zinc-600 bg-zinc-800 px-2 py-1 text-xs text-zinc-100 shadow-lg';
    tooltipElement.id='actionTooltip';
    tooltipElement.role='tooltip';
    document.body.append(tooltipElement)
  }
  tooltipTarget=element;
  tooltipElement.textContent=element.dataset.tooltip;
  tooltipElement.hidden=false;
  element.setAttribute('aria-describedby','actionTooltip');
  positionTooltip(element)
}
document.addEventListener('pointerover',event=> {
  const target=event.target.closest('[data-tooltip]');
  if(target&&target!==tooltipTarget)showTooltip(target)
});
document.addEventListener('pointerout',event=> {
  const target=event.target.closest('[data-tooltip]');
  if(target&&!target.contains(event.relatedTarget))hideTooltip()
});
document.addEventListener('focusin',event=> {
  const target=event.target.closest('[data-tooltip]');
  if(target)showTooltip(target)
});
document.addEventListener('focusout',hideTooltip);
document.addEventListener('keydown',event=> {
  if(event.key==='Escape')hideTooltip()
});
document.addEventListener('pointerdown',hideTooltip);
window.addEventListener('resize',hideTooltip);
window.addEventListener('blur',hideTooltip);
