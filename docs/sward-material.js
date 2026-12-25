/* Original fictional coastline sward field. Only material coverage, never
   altered vertices, physics, road, collision, water, or cliff relief. */
const clamp=x=>Math.max(0,Math.min(1,x));
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export function swardTag(o,y,water,region,bridge,village,cliff,coarse,patch){
 if(o<=10.2||o>=245||y<=water+.35||bridge>.14||cliff>.045)return [0,0];
 const climate=clamp(.12+.93*region.moisture-.23*region.exposure);
 const edge=sm(10.2,15.9,o)*(1-sm(145,245,o));
 const protectedLand= (1-sm(.01,.14,bridge))*(1-village*(1-sm(36.6,44.6,o)))*(1-sm(.002,.045,cliff));
 const leafIsland=sm(.22,.77,.57*coarse+.43*patch);
 const habitat=.68+.32*climate;
 const amount=clamp(edge*protectedLand*habitat*(.22+.78*leafIsland));
 return [amount,amount>0?climate:0];
}
export function createSwardUniforms(){return {uCoastSwardColor:{value:null},uCoastSwardNormal:{value:null},uCoastSwardMix:{value:0}};}
export const SWARD_FILES=[['uCoastSwardColor','sward-leaf-soil.webp',768,true],['uCoastSwardNormal','sward-leaf-soil-normal.webp',512,false]];
// Helpers are supplied to the existing one-pass Lambert terrain material.
// RGB carries photographed albedo, alpha stores source leaf-vs-soil mask.
export const SWARD_GLSL=`
vec3 swardGrade(vec4 texel,float climate){
 float leaf=clamp((texel.a*255.-4.)/251.,0.,1.);
 vec3 soil=texel.rgb*mix(vec3(.94,.87,.78),vec3(.82,.89,.75),climate);
 vec3 blades=texel.rgb*mix(vec3(1.08,.94,.84),vec3(.79,1.24,.79),climate);
 return mix(soil,blades,leaf);
}
`;
