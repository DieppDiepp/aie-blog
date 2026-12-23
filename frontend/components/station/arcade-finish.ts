// The book stands pitched towards the reader. In its own coordinates
// the spine is Y and the fore edge of the right leaf is on positive X.
export const codex = {
  height: 5.54,
  pitch: 0.245,
  width: 1.92,
  halfHeight: 1.38,
  turnSpeed: 0.61,
} as const;
export const tiltCos = Math.cos(codex.pitch);
export const tiltSin = Math.sin(codex.pitch);

// Use the existing cloth interpolant. RGB stores two printed coordinates
// and the panel type before lighting. No additional map or material pass.
export const arcadeFinish = /* glsl */ `
  // The three ground covers meet bare rock at different heights.
  // The stone tile already carries grain, relief and fine inclusions.
  // Project in metres across the whole rim, including its closing seam.
  void outcropStone(vec2 uv,float channel,float height,inout vec3 paint){
    float profile=(-channel-1.55)*8.;
    float bed=floor(profile+.1);
    float h=(profile-bed)*1.25;
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    float footprint=max(dot(dx,dx),dot(dy,dy));
    float fine=1.-smoothstep(.0016,.016,footprint);
    float grain=0.,face=0.;
    if(fine>0.){
      vec4 rock=textureGrad(strata,uv,dx,dy);
      grain=(rock.r-.54)*fine;
      face=(rock.g-rock.b+.64*(rock.a-.53))*fine;
    }
    float line=height*3.6+dot(uv,vec2(.61,-.4))+.57*grain;
    float ridge=abs(fract(line)-.5);
    float trace=fine*(1.-smoothstep(.08,.36,fwidth(line)))*(1.-smoothstep(.03,.13,ridge));
    float snow=1.-step(.5,bed),sand=1.-step(.5,abs(bed-1.));
    vec3 seam=mix(vec3(.124,.127,.134),vec3(.57,.173,.053),sand);
    seam=mix(seam,vec3(.06,.146,.246),snow);
    vec3 cap=mix(vec3(.095,.281,.04),vec3(.99,.55,.217),sand);
    cap=mix(cap,vec3(.78,1.,1.21),snow);
    float lip=h+.46*grain+.079*face-.55;
    float coat=smoothstep(-.075,.065,lip);
    float ice=snow*(1.-smoothstep(.0,.064,abs(lip+.05)));
    vec3 vein=seam*max(.2,1.+.87*grain-.34*trace+.54*face);
    vein+=ice*vec3(.057,.156,.22);
    vec3 cover=cap*(1.+(.56-.29*snow)*grain+.28*face);
    float ao=.52+.48*smoothstep(.06,.53,h);
    paint*=mix(vein,cover,coat)*(3.1*ao);
  }

  void arcadeStone(vec2 uv,inout vec3 paint,inout vec3 glow){
    vec2 aa=clamp(.62*fwidth(uv),vec2(.001),vec2(.5));
    bool shaft=uv.x>1.5;
    float x=abs(uv.x-(shaft?2.5:.5));
    float y=abs(uv.y-.5);
    float rule=millEdge(y-.41,.022,aa.y);
    vec3 metal=vec3(.97,.55,.165);
    if(shaft){
      // A continuous, rounded groove costs no extra geometry.
      paint*=.67+.51*min(1.,x*x*6.);
      paint=mix(paint,metal*(.42+.72*paint.r),rule);
      glow+=vec3(.61,.19,.04)*rule;
    }else{
      float rim=millEdge(x-.43,.034,aa.x);
      float lozenge=abs(x*.74+y-.274);
      float gilt=millEdge(lozenge,.019,aa.x+aa.y);
      float bezel=millEdge(x*.74+y,.116,aa.x+aa.y);
      float jewel=millEdge(x*.74+y,.07,aa.x+aa.y);
      paint*=1.-.47*smoothstep(.46,.5,max(x,y));
      paint=mix(paint,metal*(.34+.84*paint.r),max(max(rim,rule),gilt));
      paint=mix(paint,vec3(.018,.078,.11),bezel);
      glow+=vec3(.09,.85,1.14)*jewel+vec3(.32,.127,.021)*gilt;
    }
  }

  void arcadeIvy(vec2 uv,inout vec3 paint){
    float x=abs(uv.x*2.-1.);
    float t=uv.y;
    float fine=1.-smoothstep(.08,.47,fwidth(t)+.26*fwidth(x));
    float branch=abs(fract(t*4.1-1.23*x)-.5);
    float waist=1.-.44*smoothstep(.32,.5,t)+.25*smoothstep(.5,.57,t);
    float edge=waist*(1.-t*t)*(.058+.94*smoothstep(.0,.17,t))+.026;
    if(x>edge-.28*branch*fine)discard;
    float mid=1.-smoothstep(.016,.088,x);
    float vein=1.-smoothstep(.008,.07,branch);
    paint*=.97+.34*t+fine*(.57*mid+.29*vein-.31*x);
  }

  // Scale the nib and the rings by actual pixel coverage. The broad
  // compass and the red seal remain readable after the fine lines fade.
  void atlasInk(vec2 page,float edition,inout vec3 paint,inout vec3 glow){
    vec2 p=vec2(abs(page.x),page.y);
    vec2 aa=clamp(.6*fwidth(p),vec2(.0008),vec2(.5));
    float w=max(aa.x,.78*aa.y);
    float fine=1.-smoothstep(.014,.071,w);
    if(w>.075)return;
    vec3 unlit=glow;
    vec2 q=abs(p-.5);
    float panel=max(q.x,q.y*.955);
    float rim=millEdge(panel-.421,.008,w)+.7*millEdge(panel-.397,.003,w);
    float corner=millEdge(q.x+q.y*.955-.753,.012,1.55*w);
    float border=max(min(rim,1.),corner*millEdge(panel,.421,w));
    vec3 brass=vec3(.87,.41,.049);
    vec3 ink=vec3(.035,.101,.161);
    vec3 scarlet=vec3(.64,.074,.016);
    vec3 vellum=paint;
    float gutter=1.-smoothstep(.0,.18,p.x);
    float curl=1.-smoothstep(.0,.05,1.-p.x);
    paint*=1.-.39*gutter-.14*curl;
    paint=mix(paint,brass*vellum,border);
    glow+=vec3(.47,.21,.034)*border;
    if(panel<.381){
      vec2 v=(p-vec2(.5,.565))*vec2(1.,1.44);
      float r=length(v);
      if(page.x<0.){
        // A navigator's rose, with a fine brass ring around a blue dial.
        float disc=millEdge(r,.29,w);
        float rings=max(millEdge(r-.302,.012,w),millEdge(r-.233,.007,w));
        vec2 b=abs(v);
        float needle=min(b.x,b.y)*3.36+max(b.x,b.y);
        float star=millEdge(needle,.349,2.*w);
        float ray=millEdge(abs(b.x-b.y)*2.4+b.x+b.y,.306,2.*w);
        if(edition>.5){
          // The smaller atlases carry a sunrise, a rose and three peaks.
          if(edition<1.5){
            star=millEdge(r,.121,w);
            ray=millEdge(abs(v.y)-.153,.012,w)*disc;
            ink=vec3(.024,.24,.21);
          }else if(edition>2.5){
            star=millEdge(v.y+1.5*abs(v.x)-.141,.036,1.5*w)*disc;
            ray=millEdge(v.y+.87*abs(v.x)-.199,.019,1.3*w)*disc;
            ink=vec3(.32,.073,.022);
          }
        }
        float gem=millEdge(r,.052,w);
        paint=mix(paint,ink*(.57+vellum.g),disc);
        paint=mix(paint,brass*vellum,max(rings,ray));
        paint=mix(paint,vec3(1.,.85,.46),star);
        glow+=vec3(.58,.27,.073)*(rings+.56*star)+vec3(.13,1.12,1.6)*gem;
        float cartouche=millEdge(p.y-.239,.021,aa.y)*millEdge(q.x,.203,aa.x);
        paint=mix(paint,scarlet,cartouche);
      }else{
        // Gilt triple stroke over the rubric, then uneven rows of ink.
        float stroke=abs(p.x-.5-.74*(p.y-.761));
        float mark=max(millEdge(stroke,.022,w),millEdge(stroke-.101,.022,w));
        float seal=mark*millEdge(p.y-.761,.062,aa.y);
        float title=millEdge(p.y-.621,.016,aa.y)*millEdge(q.x,.244,aa.x);
        float row=(p.y-.196)*22.;
        float line=millEdge(fract(row+.5)-.5,.142,22.*aa.y);
        float width=.62-.17*fract(floor(row+.5)*.62+.42);
        float text=millEdge(p.x-.185-.5*width,.5*width,aa.x)*line;
        text*=millEdge(p.y-.38,.201,aa.y);
        paint=mix(paint,ink*vellum,.89*text*fine);
        paint=mix(paint,scarlet*vellum,max(title,seal));
        glow+=vec3(.84,.24,.027)*seal;
      }
      float footer=millEdge(q.x+abs(p.y-.131)*1.4,.036,1.5*w);
      paint=mix(paint,brass*vellum,footer);
    }
    float fade=smoothstep(.035,.075,w);
    paint=mix(paint,vellum,fade);
    glow=mix(glow,unlit,fade);
  }
`;
