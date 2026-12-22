// Check the fragment code actually linked by the plaza against Three's
// sampler on both atlas layouts, independent of the live scene colours.
module.exports = function checkProbe(cubeUV) {
  if (!window.probeGLSL) throw Error("Missing outdoor reflection shader");
  if (!window.railGLSL) throw Error("Missing well reflection shader");
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const gl = canvas.getContext("webgl2", { antialias: false });
  const output = new Uint8Array(size * size * 4);
  const map = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const h of [128, 256]) {
    // Vary all channels at texel scale. A half-texel shift or sampling
    // the wrong roughness bank must produce a visible residual.
    const texels = new Uint8Array(336 * h * 4);
    for (let i = 0; i < texels.length; i++)
      texels[i] = 37 * i + 51 * Math.floor(i / 1344) + (i >> 5);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 336, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, texels);
    const program = gl.createProgram();
    function add(type, code) {
      const stage = gl.createShader(type);
      gl.shaderSource(stage, "#version 300 es\nprecision highp float;\n" + code);
      gl.compileShader(stage);
      if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(stage));
      gl.attachShader(program, stage);
      gl.deleteShader(stage);
    }
    add(gl.VERTEX_SHADER, `
      void main(){
        gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
      }
    `);
    add(gl.FRAGMENT_SHADER, `
      #define ENVMAP_TYPE_CUBE_UV
      #define CUBEUV_TEXEL_WIDTH (1./336.)
      #define CUBEUV_TEXEL_HEIGHT (1./${h}.)
      #define CUBEUV_MAX_MIP ${Math.log2(h / 4)}.
      #define texture2D texture
      #define texture2DGradEXT textureGrad
      const float PI=3.14159265359, envMapIntensity=1.;
      const mat4 viewMatrix=mat4(1.);
      const mat3 envMapRotation=mat3(1.);
      uniform highp sampler2D envMap;
      ${cubeUV}
      ${window.probeGLSL}
      ${window.railGLSL}
      out vec4 verdict;
      void main(){
        vec2 cell=floor(gl_FragCoord.xy);
        float a=cell.x*2.*PI/256., b=(cell.y-128.)*PI/256.;
        vec3 n=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b));
        float r=mod(cell.x*71.+cell.y*13.,256.)/255.;
        vec3 eye=normalize(n+vec3(.49,-.17,.31));
        vec3 ray=normalize(mix(reflect(-eye,n),n,r*r));
        vec3 diff=getIBLIrradiance(n)/PI-textureCubeUV(envMap,n,1.).rgb;
        vec3 spec=getIBLRadiance(eye,n,r)-textureCubeUV(envMap,ray,r).rgb;
        vec3 error=max(abs(diff),abs(spec));
        bool ok=all(lessThan(error,vec3(.009)))&&!any(isnan(error));
        // Alternate actual lamp centres and the gaps between them.
        // Vary both range and lateral offset to catch parallax errors.
        vec2 uv=cell/255.;
        float angle=mod(cell.y,48.)*PI/24.;
        vec2 axis=vec2(sin(angle),cos(angle));
        vec2 p=axis*(5.04+1.9*uv.x)+vec2(-axis.y,axis.x)*(uv.y-.5);
        vec3 lightRay=normalize(vec3(4.88*axis.x-p.x,.15,4.88*axis.y-p.y));
        float toward=-dot(p,lightRay.xz);
        vec3 lamp=railBounce(p,lightRay,toward,.01,0.,0.,vec3(.12));
        vec3 away=railBounce(p,-lightRay,-toward,.01,0.,0.,vec3(.12));
        bool aligned=mod(cell.y,2.)==0.?lamp.r>.59:lamp.r<.08;
        bool valid=aligned && all(equal(away,vec3(0.))) && !any(isnan(lamp));
        verdict=vec4(ok?0.:1.,valid?0.:1.,0.,1.);
      }
    `);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, output);
    if (gl.getError() !== gl.NO_ERROR) throw Error("Probe check failed to render");
    for (let i = 0; i < output.length; i += 4) {
      if (output[i + 1]) throw Error("Well lamp drift at sample " + i / 4);
      if (output[i] || !output[i + 3])
        throw Error("Probe drift at height " + h + ", sample " + i / 4);
    }
    gl.deleteProgram(program);
  }
  gl.deleteTexture(map);
};
