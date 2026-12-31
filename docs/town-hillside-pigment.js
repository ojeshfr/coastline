// Material-only patch within the existing inland slope behind the service street.
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = (a, b, x) => { const t = clamp((x-a)/(b-a)); return t*t*(3-2*t); };
const mix = (a, b, w) => a + (b-a)*w;

// Both lateral limits are existing terrain stations. The nearest painted
// segment starts outside the upper 46 m town reserve and service street.
export function inTownHillside(o, z) {
  return o > 49 && o < 125 && z > -3820 && z < -3670;
}

export function townHillsidePigment(base, o, z, rise, grade, noise) {
  if (!inTownHillside(o,z) || rise <= 4 || grade >= .9) return base;
  const envelope = smooth(49,61,o)*(1-smooth(102,125,o)) *
    smooth(-3820,-3792,z)*(1-smooth(-3705,-3670,z));
  const habitat = smooth(4,8,rise)*(1-smooth(.54,.9,grade));
  const warp = (noise(o*.042,z*.039,2151)-.5)*9;
  const patch = noise((o+warp)*.083,z*.051,2152);
  const tuft = noise(o*.161,(z+warp)*.123,2153);
  const growth = smooth(.28,.70,.68*patch+.32*tuft);
  const amount = envelope*habitat*growth*.88;
  if (amount === 0) return base;

  // Linear-light olive and shaded scrub, with existing soil and stone between clumps.
  const lush = smooth(.36,.72,.56*patch+.44*tuft);
  const olive = [.139,.176,.056], scrub = [.070,.127,.036];
  return base.map((channel,i) => mix(channel,mix(olive[i],scrub[i],lush),amount));
}

export function inTownSward(o,z){
  return o>49 && o<125 && z>-3820 && z<-3648;
}

export function townSlopeSward(base,o,z,rise,grade,noise){
  if(!inTownSward(o,z)||rise<=4||grade>=1.18)return base;
  const edge=smooth(49,57,o)*(1-smooth(108,125,o))*
    smooth(-3820,-3797,z)*(1-smooth(-3664,-3648,z));
  const slope=smooth(4,9,rise)*(1-smooth(.78,1.18,grade));
  const warp=(noise(o*.044,z*.031,2171)-.5)*19;
  const stands=noise((o+warp)*.061,(z-warp)*.037,2172);
  const tufts=noise(o*.153,z*.101,2173);
  const field=.73*stands+.27*tufts;
  const cover=smooth(.19,.60,field);
  const shade=smooth(.26,.77,field);
  const amount=.93*edge*slope*cover;
  if(amount===0)return base;
  // Dry grass at patch edges, greener perennial cover in the interior.
  const dry=[.196,.226,.073], dense=[.077,.153,.041];
  return base.map((c,i)=>mix(c,mix(dry[i],dense[i],shade),amount));
}
