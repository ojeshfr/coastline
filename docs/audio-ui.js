/** Bind driving sound and local radio. Effects preference is local only;
 * radio never autoplays and no recording is assumed playable. */
export function bindAudioControls(doc,effects,radio,{storage=null,defaultOn=true}={}){
  const $=id=>doc?.getElementById?.(id)||null;
  const eBtn=$('driveAudioToggle'),eStatus=$('driveAudioStatus'),eVol=$('driveAudioVolume'),eRetry=$('driveAudioRetry');
  const files=$('localRadioFiles'),rName=$('localRadioName'),rStatus=$('localRadioStatus'),rPlay=$('localRadioPlay'),rPrev=$('localRadioPrev'),rNext=$('localRadioNext'),rClear=$('localRadioClear'),rVol=$('localRadioVolume');
  const bindings=[];const bind=(el,event,fn)=>{if(el?.addEventListener){el.addEventListener(event,fn);bindings.push([el,event,fn]);}};
  const effectOld=effects.onChange,radioOld=radio.onChange;
  const preferenceKey='coastline-drive-sound-v1';
  let wantEffects=defaultOn,attempts=0;
  const ePop=$('exhaustVolume'),mixKey='coastline-drive-mix-v1';
  try{
    const saved=JSON.parse(storage?.getItem(mixKey)||'null');
    if(Number.isFinite(saved?.effects))effects.setVolume(saved.effects);
    if(Number.isFinite(saved?.pops))effects.setPopVolume(saved.pops);
  }catch{}
  function saveMix(){
    const s=effects.status();
    try{storage?.setItem(mixKey,JSON.stringify({effects:s.volume,pops:s.popVolume}));}catch{}
  }
  try{const pref=storage?.getItem(preferenceKey);if(pref==='on'||pref==='off')wantEffects=pref==='on';}catch{}
  function savePreference(){try{storage?.setItem(preferenceKey,wantEffects?'on':'off');}catch{}}
  function unlockEffects(){
    const s=effects.status();if(!wantEffects||!s.available||s.hidden||doc?.hidden)return;
    if(s.enabled){if(s.needsGesture)void effects.resumeFromGesture();return;}
    if(s.loading)return;
    if(attempts<2){attempts++;void effects.enable();}
  }
  function onGesture(event){
    if(event?.isTrusted!==true||event.target===eBtn||event.target===eRetry||event.target?.closest?.('#driveAudioToggle,#driveAudioRetry'))return;
    if(event.type==='keydown'&&(event.repeat||event.ctrlKey||event.altKey||event.metaKey))return;
    unlockEffects();
  }
  const text=(el,v)=>{if(el&&el.textContent!==v)el.textContent=v;};
  function refreshEffects(s=effects.status()){
    const retry=wantEffects&&s.available&&!s.loading&&(s.needsGesture||(!s.enabled&&attempts>0));
    const reason=wantEffects&&s.available&&!s.enabled&&!s.loading&&attempts===0?'Sound on - starts with your first tap or key press':s.reason.replace(/Tap (?:Enable|Resume) sound/,'Use Retry sound');
    text(eStatus,reason);
    if(eBtn){eBtn.disabled=!s.available;eBtn.setAttribute('aria-pressed',String(wantEffects&&s.available));text(eBtn,wantEffects?'Mute effects':'Enable sound');}
    if(eRetry){eRetry.hidden=!retry;eRetry.disabled=!retry;text(eRetry,s.needsGesture?'Resume sound':'Retry sound');}
    if(ePop){ePop.disabled=!s.available;ePop.value=String(Math.round((s.popVolume??1)*100));}
    if(eVol){eVol.disabled=!s.available;eVol.value=String(Math.round(s.volume*100));}
  }
  function refreshRadio(s=radio.status()){
    text(rName,s.total?((s.index+1)+' / '+s.total+' · '+s.name):'No files selected');
    text(rStatus,s.reason);
    if(rPlay){rPlay.disabled=!s.available||!s.total;rPlay.setAttribute('aria-pressed',String(s.playing));text(rPlay,s.playing?'Pause':'Play');}
    if(rPrev)rPrev.disabled=s.total<2;if(rNext)rNext.disabled=s.total<2;if(rClear)rClear.disabled=!s.total;
    if(files)files.disabled=!s.available;
    if(rVol){rVol.disabled=!s.available;rVol.value=String(Math.round(s.volume*100));}
  }
  effects.onChange=s=>{try{effectOld?.(s);}catch{}refreshEffects(s);};
  radio.onChange=s=>{try{radioOld?.(s);}catch{}refreshRadio(s);};
  bind(eBtn,'click',()=>{wantEffects=!wantEffects;attempts=0;savePreference();if(!wantEffects)effects.disable();else unlockEffects();refreshEffects();});
  bind(eRetry,'click',()=>{attempts=0;unlockEffects();refreshEffects();});
  for(const event of ['pointerup','click','keydown'])bind(doc,event,onGesture);
  bind(eVol,'input',()=>{effects.setVolume(Number(eVol.value)/100);saveMix();});
  bind(ePop,'input',()=>{effects.setPopVolume(Number(ePop.value)/100);saveMix();});
  bind(files,'change',()=>{radio.setFiles(files.files);files.value='';});
  bind(rPlay,'click',()=>{if(radio.status().playing)radio.pause();else radio.preview();});
  bind(rPrev,'click',()=>radio.previous());bind(rNext,'click',()=>radio.next());bind(rClear,'click',()=>radio.clear());
  bind(rVol,'input',()=>radio.setVolume(Number(rVol.value)/100));
  refreshEffects();refreshRadio();
  return {refresh(){refreshEffects();refreshRadio();},dispose(){for(const [el,event,fn] of bindings)el.removeEventListener(event,fn);effects.onChange=effectOld;radio.onChange=radioOld;}};
}
