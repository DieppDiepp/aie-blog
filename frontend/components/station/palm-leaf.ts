// The camera and the once-baked solar pass sample the same packed blade.
// Interpolate the width along with the two wings. It is linear within
// each span, including the two triangles of the most distant palm.
export const palmSpan = /* glsl */ `
float palmSpan(float u){
  return 4.*u*(1.-u);
}`;

// x is signed coverage, y the vein highlight. Close gaps smaller than
// a pixel into a soft stripe without filling in the outer silhouette.
export const palmLeaflet = /* glsl */ `
vec2 palmLeaflet(vec2 uv,float span){
  float across=(255.*uv.y-128.)/127.;
  float d=abs(across);
  float reach=d/max(.012,span);
  // The two rows interleave. Tips sweep forward and grow in small
  // uneven groups rather than uniformly spaced cuts across the stem.
  float rib=22.*uv.x-d*(2.96-.84*d);
  // Measure before staggering the rows across the midrib.
  float pixel=fwidth(rib);
  float detail=1.-smoothstep(.21,.81,pixel);
  rib+=.42*step(0.,across);
  float cell=floor(rib);
  float chip=fract(cell*.38197);
  float fold=abs(fract(rib)-.5);
  float strand=smoothstep(.035,.78,reach);
  float slit=strand*(.106+.19*reach+.095*chip);
  // Keep groups of three leaflets visible after their individual
  // slits merge. Fade the groups too before they become subpixel.
  float tuft=(abs(fract(.31*rib+.22)-.5)-.25)*clamp(1.52-.64*pixel,0.,1.);
  float rim=.9-.43*tuft+detail*(.073-.16*chip-.1*fold);
  float cut=min(rim-reach,.505-fold-slit*detail);
  float light=1.04-.24*reach-.67*tuft+(.31-.97*fold)*detail;
  light+=.42*(1.-smoothstep(.018,.088,d));
  return vec2(cut,light);
}`;
