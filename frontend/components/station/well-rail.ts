import { deckY } from "./deck-bounds";

// Shared by the solid railing, its light ports and their reflections.
// Positions are in the plaza's world frame, not relative to each tile.
export const wellRail = {
  radius: 4.74,
  height: 1.18,
  trim: 1.09,
  posts: 24,
  lamp: 4.88,
  lampY: 0.072,
} as const;

const rim2 = wellRail.radius ** 2;
const lamp2 = wellRail.lamp ** 2;

// Trace the reflected eye ray against the cylindrical guard.
// The lower lamps protrude 14 cm beyond the posts, so at grazing angles
// their reflected footprints must be projected on a separate cylinder.
export const railBounce = /* glsl */ `
  float postAlignment(vec2 axis){
    // cos(24a) from a unit radius, with no angular wrap at the last post.
    float two=axis.y*axis.y-axis.x*axis.x;
    float four=2.*two*two-1.;
    float eight=2.*four*four-1.;
    return eight*(4.*eight*eight-3.);
  }
  vec3 railBounce(vec2 p,vec3 ray,float toward,float spread,float grain,
                  float night,vec3 floorLight){
    float range2=dot(p,p);
    float h2=dot(ray.xz,ray.xz);
    float delta=toward*toward-h2*(range2-${rim2.toFixed(4)});
    if(toward<=0. || delta<.025 || ray.y<=0.)return vec3(0.);
    // The near root in its rational form remains stable at the plinth.
    float t=(range2-${rim2.toFixed(4)})/(toward+sqrt(delta));
    float y=${deckY}+ray.y*t;
    if(t<0. || t>6.4 || y>1.8)return vec3(0.);
    float penumbra=.036+.046*t+spread;
    float fade=(1.-smoothstep(2.65,6.4,t))*smoothstep(.025,.85,delta);
    fade*=1.-smoothstep(.058,.15,spread);
    float h=y+grain*(.35+.47*t);
    float pane=smoothstep(.025,.24,h)*(1.-smoothstep(1.06,1.37,h));
    vec2 axis=(p+t*ray.xz)/${wellRail.radius};
    axis+=vec2(-axis.y,axis.x)*grain*.15*t;
    float post=smoothstep(.84-.105*t,1.,postAlignment(axis));
    post*=1.-.55*smoothstep(.4,3.8,t);
    float bar=1.-smoothstep(.023,.068+penumbra,abs(h-${wellRail.height}));
    float lip=1.-smoothstep(.02,.068+penumbra,abs(h-${wellRail.trim}));
    float portT=(range2-${lamp2.toFixed(4)})/(toward+sqrt(delta+h2*${(lamp2 - rim2).toFixed(4)}));
    float seat=postAlignment((p+portT*ray.xz)/${wellRail.lamp});
    float distanceY=abs(portT*ray.y-${(wellRail.lampY-deckY).toFixed(3)}+grain*.42);
    float lamp=smoothstep(.52,.93,seat)*(1.-smoothstep(.014,.056+penumbra,distanceY));
    float halo=smoothstep(-.42,.88,seat)*(1.-smoothstep(.03,.28+penumbra,distanceY));
    vec3 glass=vec3(.031,.127,.17)*(1.-.85*night);
    vec3 shade=pane*(glass*(1.-post)-floorLight*(.21+.34*post))-.31*lip*floorLight;
    vec3 brass=vec3(1.,.54,.21)*((.38-.28*night)*bar+.145*halo+.79*lamp);
    return (shade+brass)*fade;
  }
`;
