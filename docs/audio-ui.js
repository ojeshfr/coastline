/** Bind staged sound/radio settings. No global hotkeys, no telemetry upload,
 * nothing persisted, no assumption that a missing recording can be played. */
export function bindAudioControls(doc,effects,radio){
  const $=id=>doc?.getElementById?.(id)||null;
  const eBtn=$('driveAudioToggle'),eStatus=$('driveAudioStatus'),eVol=$('driveAudioVolume');
  const files=$('localRadioFiles'),rName=$('localRadioName'),rStatus=$('localRadioStatus'),rPlay=$('localRadioPlay'),rPrev=$('localRadioPrev'),rNext=$('localRadioNext'),rClear=$('localRadioClear'),rVol=$('localRadioVolume');
  const bindings=[];const bind=(el,event,fn)=>{if(el){el.addEventListener(event,fn);bindings.push([el,event,fn]);}};
  const effectOld=effects.onChange,radioOld=radio.onChange;
  const text=(el,v)=>{if(el&&el.textContent!==v)el.textContent=v;};
  function refreshEffects(s=effects.status()){
    text(eStatus,s.reason);
    if(eBtn){eBtn.disabled=!s.available||s.loading;eBtn.setAttribute('aria-pressed',String(s.enabled&&!s.needsGesture));text(eBtn,s.loading?'Loading…':s.needsGesture?'Resume sound':s.enabled?'Mute effects':'Enable sound');}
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
  bind(eBtn,'click',()=>{const s=effects.status();if(s.needsGesture)effects.resumeFromGesture();else if(s.enabled)effects.disable();else effects.enable();});
  bind(eVol,'input',()=>effects.setVolume(Number(eVol.value)/100));
  bind(files,'change',()=>{radio.setFiles(files.files);files.value='';});
  bind(rPlay,'click',()=>{if(radio.status().playing)radio.pause();else radio.preview();});
  bind(rPrev,'click',()=>radio.previous());bind(rNext,'click',()=>radio.next());bind(rClear,'click',()=>radio.clear());
  bind(rVol,'input',()=>radio.setVolume(Number(rVol.value)/100));
  refreshEffects();refreshRadio();
  return {refresh(){refreshEffects();refreshRadio();},dispose(){for(const [el,event,fn] of bindings)el.removeEventListener(event,fn);effects.onChange=effectOld;radio.onChange=radioOld;}};
}
