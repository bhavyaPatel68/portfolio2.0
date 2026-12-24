// The camera effects for Ultra High graphics. Loaded by world-real.js.
// The scene is drawn into memory first, then finished like film: soft contact shadows, reflections in the wet road,
// haze lit by the sun, light rays, glow, motion blur and colour.
export function makeFx({ T, renderer, scene, SUN, HAZE }) {
  const half = (o = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o })
  const shot = half({ depthBuffer: true, samples: 4 })
  shot.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType)
  const shade = half({ type: T.UnsignedByteType }), lit = half(), rays = half(), glow = Array.from({ length: 6 }, () => half())

  const flat = new T.Scene(), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), tri = new T.BufferGeometry()
  tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const quad = new T.Mesh(tri); quad.frustumCulled = false; flat.add(quad)
  const U = {
    tShot: { value: shot.texture }, tDepth: { value: shot.depthTexture }, tShade: { value: shade.texture }, tLit: { value: lit.texture }, tRays: { value: rays.texture }, tGlow: { value: glow[0].texture },
    proj: { value: new T.Matrix4() }, unproj: { value: new T.Matrix4() }, toWorld: { value: new T.Matrix4() }, was: { value: new T.Matrix4() }, toCar: { value: new T.Matrix4() },
    upV: { value: new T.Vector3() }, sunV: { value: new T.Vector3() }, sunAt: { value: new T.Vector3() }, px: { value: new T.Vector2() }, blur: { value: 0 }, time: { value: 0 },
    cool: { value: new T.Vector3(...HAZE.cool) }, warm: { value: new T.Vector3(...HAZE.warm) }
  }
  const HEAD = `
    varying vec2 vUv;
    uniform sampler2D tShot, tDepth, tShade, tLit, tRays, tGlow, tIn;
    uniform mat4 proj, unproj, toWorld, was, toCar;
    uniform vec3 upV, sunV, sunAt, cool, warm; uniform vec2 px, texel; uniform float blur, time;
    vec3 seen(vec2 uv, float d) { vec4 p = unproj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
    vec3 seen(vec2 uv) { return seen(uv, texture2D(tDepth, uv).r); }
    float speck(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    vec3 haze(vec3 dir) { return mix(cool, warm, pow(max(dot(dir, sunV), 0.0), 4.0)); }`
  const pass = (body, extra = {}, o = {}) => new T.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: HEAD + body, depthTest: false, depthWrite: false, ...o })

  // soft shade where things meet
  const shadeM = pass(`
    void main() {
      float d = texture2D(tDepth, vUv).r; vec3 p = seen(vUv, d);
      if (d >= 1.0 || p.z < -140.0) { gl_FragColor = vec4(1.0); return; }
      vec3 n = normalize(cross(dFdx(p), dFdy(p)));
      float R = clamp(.9 * proj[1][1] / -p.z * .5, .004, .12), a = speck(gl_FragCoord.xy) * 6.283, sum = 0.0;
      for (int i = 0; i < 12; i++) {
        float r = (float(i) + .5) / 12.0, t = a + float(i) * 2.4;
        vec3 v = seen(vUv + vec2(cos(t) * proj[0][0] / proj[1][1], sin(t)) * R * sqrt(r)) - p;
        float l = length(v);
        sum += max(0.0, dot(n, v) / (l + .001) - .12) * smoothstep(1.6, .1, l);
      }
      gl_FragColor = vec4(vec3(clamp(1.0 - sum / 12.0 * 2.1, 0.0, 1.0)), 1.0);
    }`)

  // reflections in the wet, then haze. The road stores how wet it is in the alpha channel.
  const litM = pass(`
    void main() {
      vec4 c = texture2D(tShot, vUv); float d = texture2D(tDepth, vUv).r;
      if (d >= 1.0) { gl_FragColor = vec4(min(c.rgb, vec3(40.0)), 1.0); return; }
      vec3 p = seen(vUv, d), dir = normalize(p);
      vec2 s = px * 1.5; float ao = (texture2D(tShade, vUv + s * vec2(1, .4)).r + texture2D(tShade, vUv + s * vec2(-.4, 1)).r + texture2D(tShade, vUv - s * vec2(1, .4)).r + texture2D(tShade, vUv - s * vec2(-.4, 1)).r) * .25;
      vec3 col = c.rgb * ao;
      float wet = clamp(1.0 - c.a, 0.0, 1.0);
      if (wet > .03 && p.z > -220.0) {
        float j = speck(gl_FragCoord.xy + time * 5.588);
        vec3 n = normalize(upV + (vec3(speck(gl_FragCoord.yx + 7.0), j, speck(gl_FragCoord.xy + 31.0)) - .5) * .02 * (1.0 - wet)), r = reflect(dir, n);
        float t = .25 * (1.0 + j * .12), last = 0.0; vec4 hit = vec4(0.0);
        for (int i = 0; i < 46; i++) {
          vec3 q = p + r * t; vec4 h = proj * vec4(q, 1.0); vec2 uv = h.xy / h.w * .5 + .5;
          if (q.z > -.2 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float dd = texture2D(tDepth, uv).r, z = seen(uv, dd).z;
          if (dd < 1.0 && q.z < z - .03 && q.z > z - .6 - t * .16) {
            float lo = last, hi = t;
            for (int k = 0; k < 5; k++) { float m = (lo + hi) * .5; vec3 e = p + r * m; vec4 g = proj * vec4(e, 1.0); uv = g.xy / g.w * .5 + .5; if (e.z < seen(uv).z) hi = m; else lo = m; }
            vec2 edge = smoothstep(vec2(0.0), vec2(.08), uv) * smoothstep(vec2(1.0), vec2(.92), uv);
            hit = vec4(min(texture2D(tShot, uv).rgb, vec3(8.0)), edge.x * edge.y); break;
          }
          last = t; t += .16 + t * .13;
        }
        float f = .05 + .95 * pow(1.0 - max(dot(-dir, upV), 0.0), 5.0);
        col = mix(col, hit.rgb, hit.a * clamp(f * 1.5, 0.0, 1.0) * smoothstep(0.0, .7, wet));
      }
      float far = 1.0 - exp(-max(0.0, length(p) - 25.0) * .00115);
      gl_FragColor = vec4(min(mix(col, haze(dir), far), vec3(40.0)), 0.0);
    }`)

  // beams of light between the trees
  const raysM = pass(`
    void main() {
      if (sunAt.z <= 0.0) { gl_FragColor = vec4(0.0); return; }
      vec2 st = (sunAt.xy - vUv) / 36.0 * .85, uv = vUv + st * speck(gl_FragCoord.xy); float w = 1.0, sum = 0.0;
      for (int i = 0; i < 36; i++) { vec4 c = texture2D(tLit, clamp(uv, 0.0, 1.0)); sum += c.a * min(dot(c.rgb, vec3(.33)), 2.5) * w; w *= .965; uv += st; }
      float near = smoothstep(1.3, 0.0, length((sunAt.xy - vUv) * vec2(px.y / px.x, 1.0)));
      gl_FragColor = vec4(vec3(sum / 36.0 * near * near * sunAt.z), 1.0);
    }`)

  const inU = { tIn: { value: null }, texel: { value: new T.Vector2() }, }
  const box = (o) => `(texture2D(tIn, vUv + texel * vec2(${o}, ${o})).rgb + texture2D(tIn, vUv + texel * vec2(-${o}, ${o})).rgb + texture2D(tIn, vUv + texel * vec2(${o}, -${o})).rgb + texture2D(tIn, vUv - texel * vec2(${o}, ${o})).rgb) * .25`
  const brightM = pass(`void main() { vec3 c = min(${box('1.0')}, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.1, 3.2, l), 1.0); }`, inU)
  const downM = pass(`void main() { gl_FragColor = vec4(${box('1.0')}, 1.0); }`, inU)
  const upM = pass(`void main() { gl_FragColor = vec4(${box('.75')}, 1.0); }`, inU, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true })

  // shutter blur, glow, exposure and colour. The car moves with the camera, so it stays sharp.
  const filmM = pass(`
    bool isCar(vec3 w) { vec3 q = (toCar * vec4(w, 1.0)).xyz; return abs(q.x) < 2.95 && abs(q.z) < 1.1 && q.y > .05 && q.y < 1.25; }
    vec3 film(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0.0, 1.0); }
    void main() {
      vec3 w = (toWorld * vec4(seen(vUv), 1.0)).xyz; vec3 col = texture2D(tLit, vUv).rgb;
      if (blur > 0.0 && !isCar(w)) {
        vec4 h = was * vec4(w, 1.0); vec2 v = (vUv - (h.xy / h.w * .5 + .5)) * blur; float l = length(v); v *= min(1.0, .05 / max(l, 1e-5));
        if (l > px.x * 1.5) {
          float n = 1.0, j = speck(gl_FragCoord.xy + time * 3.1) - .5;
          for (int i = 0; i < 9; i++) { vec2 uv = clamp(vUv + v * ((float(i) + .5 + j) / 9.0 - .5), 0.001, .999); if (!isCar((toWorld * vec4(seen(uv), 1.0)).xyz)) { col += texture2D(tLit, uv).rgb; n += 1.0; } }
          col /= n;
        }
      }
      col += texture2D(tGlow, vUv).rgb * .085 + texture2D(tRays, vUv).r * warm * .4;
      vec2 e = vUv - .5; col *= 1.0 - dot(e, e) * .62;
      col = film(col * .86);
      float g = dot(col, vec3(.3, .59, .11));
      col = mix(vec3(g), col, 1.06) + mix(vec3(-.006, .004, .009), vec3(.008, .004, -.008), g);
      col = pow(max(col, 0.0), vec3(1.0 / 2.2));
      gl_FragColor = vec4(col + (speck(gl_FragCoord.xy + fract(time) * 61.0) - .5) * .022, 1.0);
    }`)

  const run = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(flat, eye) }
  const feed = (from, m, to) => { inU.tIn.value = from.texture; inU.texel.value.set(1 / from.width, 1 / from.height); run(m, to) }
  const size = new T.Vector2(), vp = new T.Matrix4(), v3 = new T.Vector3(); let lastPos = null, w0 = 0, h0 = 0
  function resize() {
    renderer.getDrawingBufferSize(size); if (size.x === w0 && size.y === h0) return
    w0 = size.x; h0 = size.y
    const s = (t, k) => t.setSize(Math.max(2, Math.ceil(w0 / k)), Math.max(2, Math.ceil(h0 / k)))
    s(shot, 1); s(lit, 1); s(shade, 2); s(rays, 4); glow.forEach((g, i) => s(g, 2 ** (i + 1))); U.px.value.set(1 / w0, 1 / h0)
  }
  return function render(camera, carMesh, dt) {
    resize(); camera.updateMatrixWorld(); carMesh.updateMatrixWorld()
    renderer.setRenderTarget(shot); renderer.render(scene, camera)
    U.proj.value.copy(camera.projectionMatrix); U.unproj.value.copy(camera.projectionMatrixInverse); U.toWorld.value.copy(camera.matrixWorld)
    U.toCar.value.copy(carMesh.matrixWorld).invert()
    U.upV.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); U.sunV.value.copy(SUN).transformDirection(camera.matrixWorldInverse)
    v3.copy(SUN).multiplyScalar(900).add(camera.position).project(camera); U.sunAt.value.set(v3.x * .5 + .5, v3.y * .5 + .5, Math.max(0, -U.sunV.value.z))
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const cut = !lastPos || lastPos.distanceTo(camera.position) > 12 // no smear when the view jumps
    U.blur.value = dt && !cut ? Math.min(1, .0095 / dt) : 0; U.time.value = (U.time.value + dt) % 64
    if (cut) U.was.value.copy(vp)
    run(shadeM, shade); run(litM, lit); run(raysM, rays)
    feed(lit, brightM, glow[0]); for (let i = 1; i < 6; i++) feed(glow[i - 1], downM, glow[i])
    renderer.autoClear = false; for (let i = 5; i > 0; i--) feed(glow[i], upM, glow[i - 1]); renderer.autoClear = true
    run(filmM, null)
    if (dt || cut) U.was.value.copy(vp)
    lastPos = (lastPos || new T.Vector3()).copy(camera.position)
  }
}
