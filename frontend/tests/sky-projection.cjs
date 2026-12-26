// Run the plaza's actual GLSL in isolation so no screenshot, display
// colour profile or choice of sky painting can mask a projection error.
module.exports = function checkSkyProjection() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const gl = canvas.getContext("webgl2", { antialias: false });
  const program = gl.createProgram();
  function add(type, source) {
    const stage = gl.createShader(type);
    gl.shaderSource(
      stage,
      "#version 300 es\nprecision highp float;\n" + source,
    );
    gl.compileShader(stage);
    if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(stage));
    gl.attachShader(program, stage);
  }
  if (!window.apronGLSL) throw Error("Missing ground leaf field");
  if (!window.winterGLSL) throw Error("Missing conservatory projection");
  if (!window.chartGLSL) throw Error("Missing navigation deck projection");
  if (!window.workshopGLSL) throw Error("Missing workshop parallax");
  if (!window.dockGLSL) throw Error("Missing dock motion");
  if (!window.panelGLSL) throw Error("Missing hull panel decoder");
  if (!window.rushGLSL) throw Error("Missing reed silhouettes");
  if (!window.hillGLSL) throw Error("Missing atlas, petal or dial motion");
  if (!window.wallSunGLSL) throw Error("Missing sun and fill on the plaza walls");
  if (!window.trainGLSL) throw Error("Missing skirt seam");
  if (!window.trunkGLSL) throw Error("Missing tree fade");
  if (!window.gardenGLSL) throw Error("Missing garden projection");
  if (!window.turfGLSL) throw Error("Missing island turf");
  if (!window.causticGLSL) throw Error("Missing spring refraction");
  if (!window.shoreGLSL) throw Error("Missing spring projection");
  if (!window.skyProjectionGLSL) throw Error("Missing station sky shader");
  add(
    gl.VERTEX_SHADER,
    `
    void main(){
      gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
    }`,
  );
  add(
    gl.FRAGMENT_SHADER,
    window.skyProjectionGLSL + window.shoreGLSL + window.causticGLSL + window.turfGLSL +
      window.trainGLSL + window.gardenGLSL + window.trunkGLSL + window.hillGLSL +
      window.rushGLSL + window.panelGLSL +
      window.dockGLSL + window.workshopGLSL + window.chartGLSL + window.winterGLSL + window.apronGLSL +
      `
    // An opaque blocker shades the key only. For the back side of a
    // plate, neither light should even sample the depth texture.
    struct Light { vec3 direction; vec3 color; };
    const float sunStrength=1.;
    float reads=0.;
    float plazaLight(){reads+=1.;return 1.;}
    bool wallTest(vec3 geometryNormal){
      Light directLight=Light(vec3(0.,1.,0.),vec3(1.));
      ${window.wallSunGLSL[0]}
      float key=directLight.color.r;
      directLight.color=vec3(1.);
      ${window.wallSunGLSL[1]}
      bool front=geometryNormal.y>0.;
      return abs(key-(front?.13:1.))<.001 && directLight.color.r==1.
        && reads==(front?1.:0.);
    }
    out vec4 verdict;
    void main(){
      // A full turn, including the seam, all octants and both poles.
      vec2 uv=floor(gl_FragCoord.xy)/256.;
      float a=6.28318530718*uv.x;
      float h=3.14159265359*(uv.y-.5);
      vec3 ray=vec3(-cos(a)*cos(h),sin(h),sin(a)*cos(h));
      if (uv.y==0.) ray=vec3(0.,uv.x<.5?-1.:1.,0.);
      vec2 p=skyProjection(ray);
      float dx=abs(fract(p.x-uv.x+.5)-.5)*3072.;
      float dy=abs(p.y-clamp(.5+3.*(uv.y-.5),0.,1.))*512.;
      if(uv.y==0.)dy=abs(p.y-(uv.x<.5?0.:1.))*512.;
      bool ok=(dx<.03 || uv.y==0.) && dy<.03 && !any(isnan(p));
      // Project a band either side of the heel boundary into all four
      // island frames. Compare the real shader with the terrain formula.
      float row=floor(gl_FragCoord.y);
      vec2 quadrant=vec2(mod(row,2.),mod(floor(row*.5),2.));
      vec2 dir=2.*quadrant-1.;
      vec2 axis=normalize(vec2(53.,36.)*dir);
      float offset=(floor(row*.25)-31.5)*.002;
      float r=1.01*(.93+.06*cos(4.*a)+.07*sin(3.*a))+offset;
      vec2 at=vec2(-7.6*dir.y,19.8)+r*vec2(4.35*cos(a),6.15*sin(a));
      vec2 delta=at.y*axis+at.x*vec2(axis.y,-axis.x);
      float bank=coveDepth(toIsland(delta,walkwayAxis(quadrant)),dir.y);
      bool matchBank=abs(bank-5.25*offset)<.003 && bank*offset>0.;
      // Exercise the production refraction field on each bank. A foot
      // impulse must still tip the surface beyond the fine ripple LOD.
      bool lensOK;
      {
        vec2 wind=normalize(dir);
        vec2 push=vec2(sin(a),cos(a))*.32;
        float phase=row*.3;
        float lap=phase+48.*3.14159265;
        vec2 swell=springSwell(delta,phase,.006);
        vec2 repeatSwell=springSwell(delta,lap,.006);
        vec3 nearWave=springSlope(delta,swell,wind,push,phase,.006);
        vec3 looped=springSlope(delta,repeatSwell,wind,push,lap,.006);
        vec3 broad=springSlope(delta,swell,wind,vec2(0.),phase,.125);
        vec3 stepWave=springSlope(delta,swell,wind,push,phase,.125);
        // Flat, parallel swells used to repeat after just one fast
        // cycle. The slow crosscurrents must still be moving then.
        vec2 origin=springSwell(vec2(0.),0.,.006);
        vec2 cycle=springSwell(vec2(0.),6.28318531,.006);
        vec2 angles=vec2(a,h);
        vec2 diagonal=springDiagonal(sin(angles),cos(angles));
        // The two native trig evaluations round differently from the
        // sum identity (up to .00038 on SwiftShader). Stay below 1/1024.
        lensOK=distance(diagonal,vec2(sin(a+h),cos(a+h)))<.0006 &&
          distance(origin,cycle)>.1 && distance(swell,repeatSwell)<.00025 &&
          all(lessThanEqual(abs(swell),vec2(1.))) &&
          springSwell(delta,phase,.32)==vec2(0.) &&
          distance(nearWave,looped)<.003 && length(nearWave.xy)<.14 &&
          nearWave.z>=0. && nearWave.z<=1. && broad.z==0. && stepWave.z==0. &&
          distance(stepWave.xy-broad.xy,.092*push)<.00001 &&
          springFocus(vec4(0.),.01)<.05 && springFocus(vec4(1.,0.,0.,0.),.01)>.25;
      }
      // From every bank, an eye ray to the pavilion must hit glass.
      // The opposite direction and a ray over the roof see open sky.
      bool reflectionOK;
      {
        vec3 night=vec3(0.,0.,1.);
        int island=int(mod(row,4.));
        vec3 aimed=normalize(vec3(delta.x,3.,delta.y));
        vec4 wall=springHall(delta,axis,aimed,island,.012,night);
        vec4 away=springHall(delta,axis,aimed*vec3(-1.,1.,-1.),island,.012,night);
        vec4 high=springHall(delta,axis,normalize(vec3(delta.x,39.,delta.y)),island,.012,night);
        // At the centre of the frozen pool the painted moon lies
        // behind the dome. Across the open water its glare softens
        // when the waves become too small for the flight camera.
        vec3 moon=vec3(.3977833,.2290677,-.8884236);
        vec4 arc=springHall(vec2(12.10858,-17.41213),axis,moon,1,.015,night);
        vec3 glare=springSky(vec3(1.),night,.6);
        reflectionOK=wall.a==1. && away.a==0. && high.a==0. &&
          !any(isnan(wall.rgb)) && arc.a==1. && glare.b>glare.r &&
          glare.b<.22 && springSky(vec3(1.),night,.008)==vec3(1.);
      }
      // Decode the same alpha bytes as the packed floating beds.
      // Check both sides of every fold and the two ends of each fan.
      bool lilyOK;
      {
        float j=mod(row,13.);
        vec4 blade=lilyCorner(131.+j), base=lilyCorner(130.);
        vec4 left=lilyCorner(145.), right=lilyCorner(146.);
        vec4 tip=lilyCorner(147.), stamens=lilyCorner(149.+mod(row,7.));
        float rise=lilyHeave(cos(a),sin(h));
        lilyOK=blade.xy==vec2(j,1.) && base.xy==vec2(0.) &&
          left.xy==vec2(-1.,.5) && right.xy==vec2(1.,.5) && tip.xy==vec2(0.,1.) &&
          stamens.xy==vec2(mod(row,7.),1.) &&
          base.z<blade.z && blade.z<left.z && right.z==left.z && left.z<tip.z &&
          blade.w>left.w && left.w>stamens.w && stamens.w>-2.5 && blade.w<-2.1 &&
          abs(rise)<.00701 && lilyHeave(-1.,-1.)<-.0069;
      }
      // Sample the real fragment finish in all four local frames. Walk
      // over each seal, its cut-out, both guide lights and a coarse mip.
      bool pavingOK;
      {
        vec2 ink, gap;
        if(quadrant.x>.5){
          if(quadrant.y>.5){ink=vec2(0.);gap=vec2(.067,0.);}
          else{ink=vec2(0.,.18);gap=vec2(.14);}
        }else if(quadrant.y>.5){ink=vec2(.04,.055);gap=vec2(.06,-.08);}
        else{ink=vec2(.083,-.022);gap=vec2(0.);}
        float kind=mod(floor(row/4.),4.);
        float signX=mod(floor(row/16.),2.)*2.-1.;
        float rows=quadrant==vec2(0.,1.) ? 82. : 27.;
        float center=7.79+(floor(uv.x*3.)+.5)*8.29;
        float tread=7.79+(floor(uv.x*(rows-6.))+3.5)*24.87/rows;
        vec2 q=kind<2. ? vec2(0.,center)+(kind==0.?ink:gap)/.793 : vec2(signX*1.14,tread);
        float pixel=kind==3. ? .12 : .002;
        vec3 dye=vec3(.38,.32,.27);
        float gloss=.84, lamp;
        vec2 tilt=walkwayFinish(q,axis,quadrant,axis*pixel,vec2(axis.y,-axis.x)*pixel,
                                .12,1.,dye,gloss,lamp);
        pavingOK=onWalkway(q) && !onWalkway(vec2(signX*1.37,tread)) &&
          !onWalkway(vec2(0.,7.79)) && !onWalkway(vec2(0.,32.67)) &&
          length(tilt)<1. && gloss>=.28 && gloss<=.85 &&
          (kind==0. ? lamp>.8 && dye.r>.8 :
           kind==1. ? lamp<.11 && dye.r<.15 :
           kind==2. ? lamp>1.35 :
           lamp==0. && distance(dye,vec3(.38,.32,.27))<.0001 && gloss==.84);
      }
      // Dry foliage shares the bottom-left atlas corner. Exercise
      // the actual approach, cove, mip fade and all four palettes.
      vec2 patchUV=turfUV(delta*4.)*2048.;
      vec3 soil=quadrant==vec2(1.) ? vec3(.6,.24,.08) : vec3(.18,.4,.14);
      vec4 bloom=turfColor(soil,vec3(1.),quadrant,1.,.01,.7);
      vec4 shoot=turfColor(soil,vec3(.7,.5,0.),quadrant,1.,.01,.7);
      vec2 turfWind=normalize(dir);
      vec2 lean=turfLean(delta,shoot.a,turfWind,row*.125);
      // Check the loop seam, zero wind and fixed flower centres.
      // A shoot bending downwind tilts its upper normal upwind.
      bool breezeOK=shoot.a>.5 && bloom.a==0. && dot(lean,turfWind)<0. &&
        length(lean)<.4 && turfLean(delta,shoot.a,vec2(0.),a)==vec2(0.) &&
        distance(lean,turfLean(delta,shoot.a,turfWind,row*.125+48.))<.0001;
      bool turfOK=breezeOK && all(greaterThanEqual(patchUV,vec2(16.))) &&
        all(lessThanEqual(patchUV,vec2(240.))) &&
        // The outer probes reach 33.075 cm, just inside the dry fade.
        // Measure their colour and require no sample on the wet side.
        (bank>0. || !onTurf(1.,400.,bank,at)) &&
        distance(turfColor(soil,vec3(1.),quadrant,bank,.01,.7).rgb,soil)<.0001 &&
        !onTurf(1.,400.,1.,vec2(dir.x*1.35,20.)) &&
        !onTurf(0.,400.,1.,at) && onTurf(1.,400.,1.,vec2(dir.x*1.4,20.)) &&
        distance(turfColor(soil,vec3(1.),quadrant,1.,.08,.7).rgb,soil)<.0001 &&
        (quadrant.x>.5 ? (quadrant.y>.5 ? bloom.r>3.*bloom.g : bloom.b>bloom.g)
                       : (quadrant.y>.5 ? bloom.b>bloom.g : bloom.g>bloom.b));
      // Every row walks down the camera boom. Preserve the face, hands
      // and hem, including on grass whose opening is slightly narrower.
      // Foliage outside the projected shoulder must stay solid.
      float t=uv.x+.5/256.;
      float wing=mod(row,2.)==0. ? 1.12 : 1.;
      vec2 torso=t*vec2(.56*wing,mix(-.8,1.42,uv.y));
      vec2 feet=t*vec2(.33*wing,1.75);
      float body=gardenVisibility(torso,t)+gardenVisibility(feet,t);
      vec2 side=vec2(1.11*t,torso.y);
      float keep=gardenVisibility(side,t);
      // The needles and stem at the pond fill both sides of the frame
      // 0 to 1.96 m from the lens. Do not erase scenery at a long zoom,
      // near the player or behind her. Cover every zoom and transition.
      float z=t*mix(.35,11.95,uv.y);
      float wingX=4.8*(uv.y-.5);
      float visibility=terraceVisibility(z,t,wingX);
      // At the feet, leave the waterline and off-axis reeds intact.
      // Preserve the whole corridor closer to the lens and above the waist.
      float nearT=.78+.22*t;
      vec2 bankEdge=vec2(dir.x*.55*nearT,1.38*nearT);
      bool clearSight=body==0. && (t<.4 || keep==1.) &&
        meadowVisibility(vec2(0.),nearT,.23*uv.y)==1. &&
        meadowVisibility(bankEdge,nearT,.58)==1. &&
        meadowVisibility(vec2(.2,1.31)*nearT,nearT,.45)==0. &&
        meadowVisibility(torso,t,1.)==gardenVisibility(torso,t) &&
        meadowVisibility(vec2(0.),.37*t,.13)==0. &&
        terraceVisibility(1.96*t,.29*t,wingX)==0. &&
        // Walking back from the pond puts the fir mid-arm. Avoid a
        // halo on the centre line, keeping the two flanks in view.
        terraceVisibility(4.85,.71,1.46*dir.x*t)==0. &&
        terraceVisibility(4.85,.71,2.5*dir.x)==1. &&
        (z<6.67 && t<.98 || visibility==1.) &&
        visibility>=terraceVisibility(z*.99,t*.99,wingX);
      // Forest culling projects the camera arm once per tree in JS.
      // Exercise every byte of the production fade and its reverse.
      float phase=uv.x*256./255.;
      float cover=trunkCoverage(phase);
      bool intact=trunkCoverage(0.)==0. && trunkCoverage(1.)==1. &&
        cover>=trunkCoverage(phase-1./255.) &&
        abs(cover+trunkCoverage(1.-phase)-1.)<.00001 &&
        abs(cover-phase*phase*(3.-2.*phase))<.00001;
      // Sweep the wind through both directions at every pace. Sample
      // the last three pleats with their authored UVs. The old minimum
      // width collapsed them onto one another on the sheltered side.
      bool silkOK;
      {
        float wind=.125*cos(a), wave=sin(a);
        float tip=trainSeam(.107+wind,1.,-.97,1.,uv.y,wind,wave);
        float mid=trainSeam(.16+wind,1.,-.93,.94,uv.y,wind,wave);
        float edge=trainSeam(.20+wind,1.,-.86,.88,uv.y,wind,wave);
        // The lifted lining used to cut the gold seam at the .245
        // row. Clear its 119 mm intrusion without ballooning at rest
        // or displacing the bare waistband, side or lower border.
        float clearance=trainClearance(.84,.161,.85);
        float ridge=trainRidge(uv.x,uv.y,wave);
        silkOK=clearance>.119 && clearance<.135 &&
          trainClearance(.84,.161,0.)==0. && trainClearance(.84,0.,uv.y)==0. &&
          trainClearance(.3,.18,uv.y)==0. && trainClearance(.84,.38,uv.y)==0. &&
          ridge>.15 && ridge<1.85 &&
          abs(ridge-trainRidge(uv.x+1./3.,uv.y,wave))<.0001 &&
          mid-tip>.027 && edge-mid>.019 &&
          (uv.y<.18 || tip>.14) && tip<.25 &&
          trainSeam(.21,0.,-1.,1.,uv.y,wind,wave)==.21 &&
          trainSeam(.4,1.,-.14,.51,uv.y,wind,wave)==.4;
      }
      // Sweep both edges through a complete turn and return, including
      // the spine. The loose leaf must stay above the two resting pages.
      float u=floor(row*.5)/127.;
      vec2 sheet=vec2(1.92*u,.628*u+.196*sin(3.14159265*u));
      float turn=pageTurn(uv.x*10.3);
      vec2 spin=leafSpin(sheet,vec2(u,mod(row,2.)),turn);
      vec2 lifted=vec2(dot(sheet,vec2(spin.x,-spin.y)),dot(sheet,spin.yx));
      bool fold=abs(length(lifted)-length(sheet))<.0005 &&
        lifted.y>=sheet.y-.002 && pageTurn(0.)==0. && pageTurn(5.15)==1. &&
        (turn!=1. || abs(lifted.x+sheet.x)<.002) &&
        (turn!=0. || abs(lifted.x-sheet.x)<.002);
      // Test the actual packed reed decoder and the three silhouettes.
      // Staggered shoulders and the lower fold follow the tip.
      // The centre must stay connected across the triangle seam.
      bool rushOK;
      {
        float level=mod(row,8.);
        vec3 left=rushCorner(4.*level);
        vec3 right=rushCorner(4.*level+1.);
        vec3 tip=rushCorner(4.*level+2.);
        vec3 ridge=rushCorner(4.*level+3.);
        vec2 line=mix(vec2(0.),tip.xy,uv.x);
        float side=mod(row,2.)<1. ? -1. : 1.;
        float h=.2+.65*uv.y;
        float foot=rushLift(h,0.,-.039);
        float relaxed=rushLift(h,.16,.002);
        float bend=rushLift(h,.16*t,.002);
        rushOK=h+foot>0. && h+foot<.06 &&
          relaxed==.002 && bend>=foot-.0001 && bend<=relaxed+.0001 &&
          rushLift(h,.16*t+.001,.002)>=bend-.0001 &&
          left.xy==vec2(-1.,.39) && right.xy==vec2(1.,.55) &&
          ridge.xy==vec2(-.64,.76) &&
          tip.xy==vec2(0.,1.) && abs(tip.z-.12*level)<.0001 &&
          abs(left.z-.39*tip.z)<.0001 && abs(right.z-.55*tip.z)<.0001 &&
          abs(ridge.z-.76*tip.z)<.0001 &&
          rushBlade(line).x<=0. && rushBlade(vec2(side*.44,.55)).x<0. &&
          rushBlade(vec2(side*.285,.55)).x>.03 &&
          rushBlade(vec2(side*.34,.81)).x>0.;
      }
      // Visit each petal at 256 ages, including both sides of the
      // recycle point. A gust must stay inside the swept hill box.
      float seed=mod(row,72.);
      float age=uv.x+.5/256.;
      float seconds=(age+1.-fract(seed*.618034))/(.098+.061*fract(seed*.431));
      vec2 wind=vec2(cos(a),sin(a));
      vec3 center=petalFall(vec2(0.),seed,12.,seconds,wind);
      vec3 edge=petalFall(dir*vec2(.07,.095),seed,12.,seconds,wind);
      float span=length(edge-center);
      bool drift=abs(center.y+12.*age)<.111 &&
        abs(edge.x)<1.61 && abs(edge.z)<1.33 && span<.112 &&
        (age>.002 && age<.998 || span<.002) &&
        (age<.1 || age>.85 || span>.055);
      // Compare the real pivot rotation with a direct xz projection.
      // An orbit must not drift vertically, including at either pole.
      vec3 arm=ray*4.51;
      vec3 dial=hillRotate(arm,vec3(0.,1.,0.),wind);
      vec3 projected=vec3(dot(arm.xz,wind),arm.y,dot(arm.zx,vec2(wind.x,-wind.y)));
      // Compare against the input arm. Trig approximations in the test
      // ray already change its radius, even with zero rotation.
      bool orbit=distance(dial,projected)<.0002 &&
        abs(length(dial)-length(arm))<.0015;
      // All 16 finish tags, both borders and the old byte-scale hull.
      float code=mod(row,16.);
      float station=floor(uv.x*132.);
      float local=floor(floor(row/16.)*4095./15.);
      vec2 panel=panelCoordinates(vec2(256.+station*480.,4096.*code+local));
      vec2 legacy=panelCoordinates(vec2(36.,23.));
      bool packedOK=distance(panel,vec2(station/6.,2.*code+local/4095.))<.00002 &&
        distance(legacy,vec2(6.,23.))<.00002;
      // Keep the extended windrow on the north deck, never the bridge
      // tiles, the island lawns or the opposite recital terrace.
      bool leavesOK;
      {
        vec2 deck=vec2((uv.x-.5)*9.,-17.-5.*uv.y);
        float radius=length(deck);
        vec2 fall=groundLeaves(deck,radius);
        vec2 bridge=vec2(53.,-36.)*(radius/length(vec2(53.,36.)));
        leavesOK=onApron(deck,radius) && fall==vec2(1.) &&
          !onApron(-deck,radius) && !onApron(bridge,radius) &&
          !onApron(deck,60.) && groundLeaves(-deck,radius)==vec2(0.) &&
          groundLeaves(bridge,radius)==vec2(0.) &&
          groundLeaves(vec2(deck.x,-10.),11.)==vec2(1.,0.);
      }
      // Sweep a real 16 mm joint across a pixel. Compare against
      // interval intersection, then check a corner and both axes.
      bool jointOK;
      {
        float footprint=.001+.139*uv.y;
        float offset=.08*uv.x;
        float hi=min(.008,offset+.5*footprint);
        float lo=max(-.008,offset-.5*footprint);
        float weight=max(0.,hi-lo)/footprint;
        vec2 pixel=vec2(footprint,.01), gap=vec2(offset,.75);
        float x=tileJoint(gap,pixel);
        jointOK=abs(x-weight)<.0001 && abs(tileJoint(gap.yx,pixel.yx)-x)<.0001 &&
            abs(tileJoint(vec2(offset),pixel.xx)-x*(2.-x))<.0001;

        // Follow the bronze lip through a complete turn at positive
        // and negative crossings. Skip alternate corners and far mips.
        vec2 n=vec2(cos(6.2831853*uv.x),sin(6.2831853*uv.x));
        vec2 pos=vec2(row<128.?12.:-12.,3.)+.058*n;
        vec3 ink=vec3(0.);
        vec2 lean=vec2(0.);
        float finish=.85;
        tileSocket(pos,length(pos),.003,ink,finish,lean);
        jointOK=jointOK && ink.r>ink.g && ink.g>ink.b && finish<.4 && dot(n,lean)>.3;
        ink=vec3(0.);
        tileSocket(pos,length(pos),.07,ink,finish,lean);
        tileSocket(pos+vec2(0.,1.5),length(pos+vec2(0.,1.5)),.003,ink,finish,lean);
        tileSocket(vec2(0.,15.),15.,.003,ink,finish,lean);
        jointOK=jointOK && ink==vec3(0.);
      }
      // Project the actual lane lights at both sides of the angle seam.
      // Every other column probes a joint. Change pixel footprint between
      // 2 mm and 14 cm, including subpixel coverage at the grazing edge.
      bool courseOK;
      {
        float segment=mod(row,132.)+.5*mod(floor(uv.x*256.),2.);
        float theta=(segment-66.)*6.28318530718/132.;
        vec2 aim=vec2(sin(theta),cos(theta));
        float pixel=.002+.138*uv.x;
        vec2 dr=aim*pixel, dt=vec2(aim.y,-aim.x)*.005;
        vec3 col=vec3(0.);
        float coat=.8;
        vec2 slope=vec2(0.);
        float lamp=courseLight(aim*18.6,18.6,dr,dt,1.,col,coat,slope);
        float expected=fract(segment)<.1?.54*min(1.,.11/pixel):0.;
        courseOK=abs(lamp-expected)<.001 && coat<.4 &&
          onLightTrack(18.6) && !onLightTrack(19.) && !onLightTrack(18.);
      }
      // Check the two optical depths on both rings with oblique rays.
      // Cross the UV seam and clock wrap together, even at negative bays.
      // Cross the zero pane in both directions, including negative
      // coordinates. The same pot must reappear after one complete turn.
      bool winterOK;
      {
        float upper=mod(row,2.);
        vec2 pane=vec2((floor(uv.x*34.)-8.+.37)*(30./17.),uv.y);
        vec2 slope=(uv*2.-1.)*2.38;
        vec4 layers=gardenPlanes(pane,slope);
        vec3 pot=gardenPot(pane.x,upper);
        vec3 wrap=gardenPot(pane.x+30.,upper);
        winterOK=distance(pane-layers.zw,slope*vec2(.34,.14))<.00002 &&
          distance(pane-layers.xy,slope*vec2(1.,.53))<.00002 &&
          abs(wrap.x-pot.x-17.)<.00002 && distance(pot.yz,wrap.yz)<.00002 &&
          abs(fract(pot.x)-mix(.58,.05,upper))<.00002;
      }
      bool chartOK;
      {
        float upper=mod(row,2.);
        vec2 sight=(uv*2.-1.)*2.38;
        vec4 layers=chartPlanes(uv,sight,upper);
        vec2 wall=uv-layers.xy, desk=uv-layers.zw;
        float bay=mod(floor(row*.5),44.)-11.;
        float slot=mod(bay,11.);
        bool plot=slot==0. || slot==4. || slot==7.;
        float time=48.*uv.x;
        vec3 bearing=chartBearing(bay,time);
        vec3 wrap=chartBearing(bay+22.,time+48.);
        vec2 quarter=chartBearing(bay,time+2.).xy;
        chartOK=distance(wall,desk/.32)<.00002 &&
          dot(wall,sight)>dot(desk,sight)-.00001 &&
          dot(wall,sight)>=.36*dot(sight,sight) &&
          abs(chartLean(bay,time))<=.0181 &&
          length(vec2(chartLean(bay,time),chartLean(bay,time+1.)))>.0178 &&
          distance(bearing,wrap)<.003 &&
          (plot ? bearing.z==1. && abs(length(bearing.xy)-1.)<.002 &&
            distance(quarter,vec2(-bearing.y,bearing.x))<.003 : bearing==vec3(0.)) &&
          abs(chartLean(bay,time)-chartLean(bay+22.,time+48.))<.0001;
      }
      // Sample all six sweeps, both leaves, their normals and the wrap.
      float journey = row >= 254. ? 48. : 8.*(uv.x+mod(floor(row/2.),6.));
      float signZ = mod(row,2.)<1. ? 1. : -1.;
      vec3 gate=vec3(18.17,.08,signZ*.136), rod=vec3(-1.,0.,0.);
      vec3 blade=vec3(19.2,1.46,1.), axisN=vec3(0.,0.,1.);
      vec3 steady=gate;
      dockPose(gate,rod,vec2(12.5,18.5),journey);
      dockPose(blade,axisN,vec2(15.33,18.25),journey);
      dockPose(steady,rod,vec2(12.5,20.),journey);
      float shift=gate.z*signZ-.136;
      vec3 spun=blade-vec3(19.2,1.46,0.);
      float sweep=mod(journey,8.);
      // Optical depth moves the rear panel farther than the bench.
      // Only the upper track can move when the clock advances.
      float level=3.*uv.y;
      vec2 tilt=vec2(2.*uv.x-1.,0.)*3.;
      vec4 low=workshopLayers(vec2(.5,.25),tilt,signZ>0.,0.,journey,level);
      vec4 high=workshopLayers(vec2(.5,.72),vec2(0.),true,0.,journey,0.);
      vec4 repeatPose=workshopLayers(vec2(.5,.72),vec2(0.),true,0.,journey+48.,0.);
      vec4 sampleAt=workshopUV(low,level)*192.-vec4(96.,0.,96.,144.);
      vec4 clearance=min(sampleAt,vec4(96.,48.,96.,48.)-sampleAt);
      bool glassOK=abs(low.x-.5)+.0001>=2.*abs(low.z-.5) &&
        low==workshopLayers(vec2(.5,.25),tilt,signZ>0.,0.,0.,level) &&
        all(greaterThanEqual(clearance,vec4(.5*exp2(ceil(level))))) &&
        distance(high,repeatPose)<.00001 && abs(high.z-.5)<.216 &&
        (sweep!=0. || high.z>.71) && (sweep!=4. || high.z<.29);
      bool dockOK=glassOK && shift>=-.001 && shift<=2.041 &&
        (sweep!=0. || abs(shift-2.04)<.001) && (sweep!=4. || abs(shift)<.001) &&
        distance(spun,axisN)<.0002 && abs(length(spun)-1.)<.0015 &&
        distance(spun.yz,row<254. ? vec2(-sin(3.*a),cos(3.*a)) : vec2(0.,1.))<.003 &&
        steady==vec3(18.17,.08,signZ*.136) && rod==vec3(-1.,0.,0.);
      verdict=vec4(!jointOK ? .03125 : !silkOK ? .0625 : !courseOK ? .125 : !packedOK ? .25 : !fold ? .5 : ok ? 0. : 1.,!winterOK ? .03125 : !leavesOK ? .0625 : !chartOK ? .125 : !dockOK ? .25 : !orbit ? .5 : matchBank ? 0. : 1.,
        !rushOK ? .015625 : !reflectionOK ? .03125 : !lilyOK ? .0625 : !lensOK ? .125 : !pavingOK ? .1875 : !turfOK ? .25 : !drift ? .5 : clearSight && intact ? 0. : 1.,wallTest(ray) ? 1. : 0.);
    }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const buf = new Uint8Array(size * size * 4);
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  if (gl.getError() !== gl.NO_ERROR) throw Error("Sky check failed to render");
  for (let i = 0; i < buf.length; i += 4) {
    if (buf[i + 2] && buf[i + 2] < 6) throw Error("Reed fan drift at sample " + i / 4);
    if (buf[i + 2] && buf[i + 2] < 12) throw Error("Pavilion reflection drift at sample " + i / 4);
    if (buf[i + 2] && buf[i + 2] < 24) throw Error("Lily fold drift at sample " + i / 4);
    if (buf[i + 2] && buf[i + 2] < 40) throw Error("Spring refraction drift at sample " + i / 4);
    if (buf[i + 2] && buf[i + 2] < 56) throw Error("Paving or guide light drift at sample " + i / 4);
    if (buf[i + 2] && buf[i + 2] < 90) throw Error("Turf drift at sample " + i / 4);
    if (buf[i + 2] && buf[i + 2] < 200) throw Error("Petal flight drift at sample " + i / 4);
    if (buf[i + 2]) throw Error("Foliage visibility drift at sample " + i / 4);
    if (buf[i + 1] && buf[i + 1] < 12) throw Error("Conservatory parallax drift at sample " + i / 4);
    if (buf[i + 1] && buf[i + 1] < 24) throw Error("Ground leaf drift at sample " + i / 4);
    if (buf[i + 1] && buf[i + 1] < 48) throw Error("Navigation deck drift at sample " + i / 4);
    if (buf[i + 1] && buf[i + 1] < 90) throw Error("Dock drift at sample " + i / 4);
    if (buf[i + 1] && buf[i + 1] < 200) throw Error("Dial drift at sample " + i / 4);
    if (buf[i + 1]) throw Error("Shoreline drift at sample " + i / 4);
    if (!buf[i + 3]) throw Error("Wall shadow leaked at sample " + i / 4);
    if (buf[i] && buf[i] < 12) throw Error("Court joint or socket drift at sample " + i / 4);
    if (buf[i] && buf[i] < 24) throw Error("Skirt seam collapsed at sample " + i / 4);
    if (buf[i] && buf[i] < 48) throw Error("Light course flicker at sample " + i / 4);
    if (buf[i] && buf[i] < 90) throw Error("District panel drift at sample " + i / 4);
    if (buf[i] && buf[i] < 200) throw Error("Atlas hinge drift at sample " + i / 4);
    if (buf[i])
      throw Error("Sky projection drift at sample " + i / 4);
  }
};
