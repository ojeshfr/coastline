export function garagePreviewText(detail, compatibility=false){
  if(compatibility)return '2D vehicle preview';
  if(detail?.pending)return 'Loading detailed model…';
  if(detail?.active==='hero'||detail?.active==='porsche-preview')return 'Detailed vehicle preview';
  if(detail?.active==='porsche-compact')return 'Compact 911 exterior';
  if(detail?.active==='legacy')return 'Standard vehicle preview';
  return 'Basic preview · detail unavailable';
}

export function presentGaragePreview(element,detail,compatibility=false){
  if(!element)return;
  const text=garagePreviewText(detail,compatibility);
  if(element.textContent!==text)element.textContent=text;
}
