// Mirrored bays share vertical seams. The rotor carries its own material
// coordinates through the wind transform, including the folds and bindings.
// The two surfaces reuse the existing meadow varying and need no texture.
export const millFinish = /* glsl */ `
  // Exact overlap between a stripe and a pixel with half-width w.
  // A binding thinner than one pixel loses coverage instead of blooming.
  float millEdge(float d,float r,float w){
    float inv=1./w;
    return clamp((w+r-abs(d))*(.5*inv),0.,min(r*inv,1.));
  }

  void millTower(vec2 p,inout vec3 paint,inout vec3 glow){
    vec2 aa=clamp(fwidth(p)*.59,vec2(.001),vec2(.45));
    float x=abs(p.x-.5),h=p.y;
    vec3 brass=vec3(.99,.53,.16);
    vec3 iron=vec3(.021,.046,.071);
    vec3 lamp=vec3(1.,.42,.074);
    float seam=millEdge(x-.5,.019,aa.x);
    if(h>10.08 || (h>6.23 && h<7.12)){
      float course=h>10.08 ? h-10.37 : h-6.72;
      float roof=smoothstep(10.42,10.72,h);
      float eave=millEdge(course,.039,aa.y);
      float collar=millEdge(h-12.46,.071,aa.y);
      paint*=1.-.68*seam*roof;
      paint+=brass*(.23*seam*roof+.16*millEdge(course,.137,aa.y));
      glow+=lamp*(1.07*eave+.18*collar);
    }else if(h>=7.12){
      // Copper mullions and a low strip of reflected sky below the eaves.
      float frame=millEdge(x-.448,.033,aa.x);
      float shade=1.-smoothstep(9.35,10.17,h);
      float bar=millEdge(h-9.29,.051,aa.y);
      float window=millEdge(x,.373,aa.x)*millEdge(h-8.55,1.16,aa.y);
      float fleck=millEdge(p.x-.31+.32*(h-8.5),.069,aa.x+.32*aa.y);
      vec3 glass=iron+vec3(.063,.324,.48)*(.12+.51*shade+.34*fleck);
      vec3 bay=mix(iron,mix(glass,brass,.59*bar),window);
      paint=mix(bay,brass,frame)*(.37+.69*paint.g);
      float warm=millEdge(x,.243,aa.x)*millEdge(h-9.61,.062,aa.y);
      glow+=lamp*(1.58*warm+.25*window*millEdge(h-8.76,.32,aa.y));
    }else if(h>1.12){
      // Recessed gills and a brass oculus on each of the twelve bays.
      float joinery=millEdge(x-.41+.018*(h-3.),.011,aa.x);
      paint*=1.-.73*max(joinery,seam);
      float lift=.27+.71*paint.g;
      if(h>4.24){
        float hole=length(vec2(x*1.01,h-5.23));
        float w=aa.x+aa.y*.62;
        float port=millEdge(hole,.228,w);
        float bezel=millEdge(hole-.28,.052,w);
        paint*=1.-.42*smoothstep(5.74,6.29,h);
        paint=mix(paint,brass*lift,bezel);
        paint=mix(paint,iron,port);
        glow+=lamp*port*(.16+1.13*millEdge(hole,.164,w));
      }else{
        float band=millEdge(h-1.51,.094,aa.y);
        float edge=x+.12*max(0.,abs(h-2.89)-.62);
        float shape=millEdge(h-2.89,1.06,aa.y);
        float trim=millEdge(edge-.23,.02,aa.x)*shape;
        float vent=millEdge(edge,.193,aa.x)*shape;
        float slot=millEdge(fract(h*4.)-.5,.237,4.*aa.y);
        paint=mix(paint,brass*lift,max(trim,band));
        paint=mix(paint,iron,vent*(.73+.25*slot));
        glow+=vent*slot*vec3(.029,.084,.119)+band*.059*lamp;
      }
    }else{
      glow+=lamp*.23*millEdge(h-1.01,.048,aa.y);
    }
  }

  void millCloth(vec2 uv,inout vec3 paint,inout vec3 glow){
    vec2 aa=clamp(.62*fwidth(uv),vec2(.001),vec2(.49));
    float u=uv.x,v=uv.y;
    float detail=1.-smoothstep(.048,.26,aa.x);
    float rib=abs(fract(v+.5)-.5);
    float edge=min(u,1.-u);
    float binding=millEdge(edge,.065,aa.x);
    float stitch=millEdge(edge-.1,.011,aa.x);
    float tape=millEdge(rib,.026,aa.y);
    float crease=millEdge(rib,.139,aa.y);
    float camber=4.*u*(1.-u);
    // A vermilion tip with a bright edging and three oblique stripes.
    float tip=smoothstep(5.78-aa.y,5.78+aa.y,v);
    float stripe=abs(v-4.63-.63*(u-.5));
    float tick=millEdge(stripe,.071,aa.y)+millEdge(stripe-.273,.071,aa.y);
    float emblem=millEdge(u-.5,.267,aa.x)*min(1.,tick);
    float thread=millEdge(v-5.61,.048,aa.y);
    float slash=max(tip,emblem*detail);
    vec3 cloth=(paint*1.25+vec3(.116,.113,.09))*(.93+.27*camber-.23*crease);
    cloth=mix(cloth,vec3(.96,.143,.032)*(.44+1.78*paint.r),slash);
    cloth=mix(cloth,vec3(.033,.106,.154),binding);
    cloth=mix(cloth,vec3(.89,.54,.213)*(.6+paint.r),detail*max(stitch,tape));
    paint=cloth;
    glow+=vec3(1.,.6,.18)*(.58*thread+.17*tape*detail);
  }
`;
