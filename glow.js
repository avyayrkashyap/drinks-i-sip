/* Light that spreads as it does in an eye or a lens: after dark, whatever is bright in the finished picture (windows, lamps,
   signs, headlights) bleeds softly into what's round it. The picture is copied, halved and blurred a few times over, and
   laid back on top. By day it isn't run at all. */
import * as THREE from 'three';

const pass = (fragmentShader, uniforms, blend = {}) => new THREE.ShaderMaterial({ uniforms, depthTest:false, depthWrite:false, toneMapped:false, ...blend,
  vertexShader:'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader });
const ADD = { blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor };

export function glow(levels){
  const map = { value:null }, uTexel = { value:new THREE.Vector2() }, uAmount = { value:0 };
  // four taps a pixel and a half out: a soft halving. The first also keeps only what's bright, in linear light
  const taps = f => `uniform sampler2D map; uniform vec2 uTexel; uniform float uAmount; varying vec2 vUv;\nvec3 tap(vec2 o){ vec3 c = texture2D(map, vUv + o * uTexel).rgb; ${f} }`;
  const four = 'void main(){ gl_FragColor = vec4((tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0))) * 0.25, 1.0); }';
  const uniforms = { map, uTexel, uAmount };
  const pick = pass(taps('c *= c; float m = max(c.r, max(c.g, c.b)); return c * smoothstep(0.12, 0.7, m);') + four, uniforms);
  const down = pass(taps('return c;') + four, uniforms);
  const up = pass(taps('return c * 0.6;') + `void main(){ gl_FragColor = vec4((tap(vec2(-1.0, 0.0)) + tap(vec2(1.0, 0.0)) + tap(vec2(0.0, 1.0)) + tap(vec2(0.0, -1.0))) / 6.0
    + (tap(vec2(-0.5)) + tap(vec2(0.5)) + tap(vec2(0.5, -0.5)) + tap(vec2(-0.5, 0.5))) / 12.0, 1.0); }`, uniforms, ADD);
  // light adds up in linear terms, but the picture isn't: this is the difference, near enough, over a mid tone
  const lay = pass(taps('return c;') + 'void main(){ gl_FragColor = vec4(sqrt(tap(vec2(0.0)) * uAmount + 0.01) - 0.1, 0.0); }', uniforms,
    { blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneMinusSrcColorFactor });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pick), scene = new THREE.Scene().add(quad), camera = new THREE.Camera();
  quad.frustumCulled = false;
  let picture = null, sizes = [];

  return (renderer, w, h, amount) => {
    if(picture?.image.width !== w || picture.image.height !== h){
      picture?.dispose(); sizes.forEach(t => t.dispose());
      picture = Object.assign(new THREE.FramebufferTexture(w, h), { minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter });
      sizes = Array.from({ length:levels }, (_, i) => new THREE.WebGLRenderTarget(Math.max(w >> i + 2, 1), Math.max(h >> i + 2, 1), { type:THREE.HalfFloatType, depthBuffer:false }));
    }
    const draw = (material, from, to) => {
      quad.material = material; map.value = from; uTexel.value.set(1 / from.image.width, 1 / from.image.height);
      renderer.setRenderTarget(to); renderer.render(scene, camera);
    };
    renderer.setRenderTarget(null);
    renderer.copyFramebufferToTexture(picture);
    draw(pick, picture, sizes[0]);
    for(let i = 1; i < levels; i++) draw(down, sizes[i - 1].texture, sizes[i]);
    for(let i = levels - 1; i > 0; i--) draw(up, sizes[i].texture, sizes[i - 1]);
    uAmount.value = amount;
    draw(lay, sizes[0].texture, null);
  };
}
