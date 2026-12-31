// Indirect canopy fill from the same scene sun and hemisphere used by the
// terrain. This is directional diffuse-average illumination of prelit
// billboard photographs, not an actual shaded leaf BRDF or added light.
const bound=(x,a,b)=>Math.min(b,Math.max(a,x));
export function setCanopyLight(color,sun,hemi,base,high){
 if(!high||!sun?.color||!hemi?.color||!hemi.groundColor||
   !Number.isFinite(sun.intensity+hemi.intensity)||
   !Number.isFinite(sun.color.r+sun.color.g+sun.color.b+hemi.color.r+hemi.color.g+hemi.color.b+hemi.groundColor.r+hemi.groundColor.g+hemi.groundColor.b))return color.setScalar(base);
 // Approximate average projected cosine .49 for heterogeneous leaf normals,
 // upper-sky weight .65, lower bounced-light weight .35. Lambert / pi,
 // calibrated once for the existing partially prelit leaf texture contrast.
 // A small neutral floor avoids crushing silhouette detail under heavy rain.
 const a=bound(hemi.intensity,0,4)*1.57/Math.PI,d=bound(sun.intensity,0,5)*.49*1.57/Math.PI;
 const r=.035+a*(.65*hemi.color.r+.35*hemi.groundColor.r)+d*sun.color.r;
 const g=.035+a*(.65*hemi.color.g+.35*hemi.groundColor.g)+d*sun.color.g;
 const b=.035+a*(.65*hemi.color.b+.35*hemi.groundColor.b)+d*sun.color.b;
 const l=.2126*r+.7152*g+.0722*b;
 // Preserve some neutral prelit photograph shading rather than recoloring
 // leaves super-saturated under an extreme sunset or blue night sky.
 const daytime=bound((sun.intensity-.95)/1.55,0,1);
 return color.setRGB(bound((.87*r+.13*l)*(1-.046*daytime),.035,1.16),
  bound((.87*g+.13*l)*(1+.041*daytime),.035,1.16),
  bound((.87*b+.13*l)*(1-.056*daytime),.035,1.16));
}
