// Medium, High and Ultra High graphics: painted textures, real light and reflections. Loaded by game.js.
export async function build({ T, renderer, Spa, touch, high, ultra }) {
  const { track, line, N, WIDTH, KERB, WALL, wrap } = Spa
  const LAP = Spa.length
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b)

  // ==================== scene ====================
  const SKY = 0xc3d3db // the haze on the horizon, which everything far away fades into
  const SUN = (ultra ? new T.Vector3(.62, .34, -.6) : new T.Vector3(.56, .62, -.5)).normalize() // Ultra is golden hour, after rain
  const HAZE = { cool: [.3, .36, .48], warm: [1.7, .8, .3] }
  const scene = new T.Scene()
  scene.background = new T.Color(SKY)
  if (!ultra) scene.fog = new T.Fog(SKY, 90, 1150)
  const camera = new T.PerspectiveCamera(56, 1, 1, 1700)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.shadowMap.enabled = true
  if (ultra) renderer.toneMapping = T.NoToneMapping // fx-ultra.js develops the picture instead
  renderer.shadowMap.type = T.PCFSoftShadowMap
  scene.add(ultra ? new T.HemisphereLight(0xa9bddb, 0x5a5238, 1.45) : new T.HemisphereLight(0xcfe2f2, 0x6b7350, 1.55))
  const sun = ultra ? new T.DirectionalLight(0xffbe7a, 6.4) : new T.DirectionalLight(0xfff0d2, 3.6)
  sun.castShadow = true // only the car casts one, so a small, sharp shadow map is enough
  sun.shadow.mapSize.setScalar(high ? 1024 : 512); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 10, far: 90 })
  const REACH = 105
  if (ultra) { // here everything casts a shadow, so the map covers the road ahead
    sun.shadow.mapSize.setScalar(4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05
    Object.assign(sun.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 620 })
  }
  scene.add(sun, sun.target)

  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const lam = (color, o = {}) => new T.MeshLambertMaterial({ color, ...o })

  function canvasTex(w, h, draw, rx = 1, ry = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    draw(c.getContext('2d'), w, h)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8
    return t
  }
  // smooth random values from 0 to 1 that repeat at the edges; stretch makes them streaky
  function noise(size, cells, octaves = 5, stretch = 1, gain = .5) {
    const out = new Float32Array(size * size); let amp = 1, total = 0
    for (let o = 0, c = cells; o < octaves; o++, c *= 2, amp *= gain) {
      const cy = Math.max(1, Math.round(c * stretch)), g = Float32Array.from({ length: c * cy }, rnd)
      for (let y = 0; y < size; y++) {
        const fy = y / size * cy, y0 = Math.floor(fy), v = fy - y0, ty = v * v * (3 - 2 * v), ra = y0 * c, rb = ((y0 + 1) % cy) * c
        for (let x = 0; x < size; x++) {
          const fx = x / size * c, x0 = Math.floor(fx), u = fx - x0, tx = u * u * (3 - 2 * u), x1 = (x0 + 1) % c
          const a = g[ra + x0], b = g[rb + x0]
          out[y * size + x] += amp * ((a + (g[ra + x1] - a) * tx) * (1 - ty) + (b + (g[rb + x1] - b) * tx) * ty)
        }
      }
      total += amp
    }
    for (let i = 0; i < out.length; i++) out[i] /= total
    return out
  }
  const pixels = (w, h, fn, data) => { // a texture worked out pixel by pixel; fn fills c with red, green, blue and alpha
    const t = canvasTex(w, h, (g) => { const im = g.createImageData(w, h), c = [0, 0, 0, 255]; for (let i = 0; i < w * h; i++) { fn(c, i % w, Math.floor(i / w), i); im.data.set(c, i * 4) } g.putImageData(im, 0, 0) })
    if (data) t.colorSpace = T.NoColorSpace
    return t
  }
  const bumps = (h, n, k) => pixels(n, n, (c, x, y) => { // surface bumps from a height field
    const dx = (h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n]) * k, dy = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * k, l = 1 / Math.hypot(dx, dy, 1)
    c[0] = 127.5 - dx * l * 127.5; c[1] = 127.5 + dy * l * 127.5; c[2] = 127.5 + l * 127.5
  }, true)
  const smooth = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u) }

  // ---------- sky: painted once, shown on a dome, and reflected in the car and the road ----------
  const cloudN = noise(512, 5, 6), cloud = (x, z) => cloudN[((Math.floor(z * 512) % 512 + 512) % 512) * 512 + ((Math.floor(x * 512) % 512 + 512) % 512)]
  const mixTo = (c, r, g, b, k) => { c[0] += (r - c[0]) * k; c[1] += (g - c[1]) * k; c[2] += (b - c[2]) * k }
  const goldenSky = () => { // brighter than white near the sun, so it can really glow
    const W = 2048, H = 1024, out = new Uint16Array(W * H * 4), c = [0, 0, 0], half = T.DataUtils.toHalfFloat, one = half(1), { cool, warm } = HAZE
    for (let j = 0; j < H; j++) {
      const el = ((j + .5) / H - .5) * Math.PI, y = Math.sin(el), ce = Math.cos(el)
      for (let i = 0; i < W; i++) {
        const az = ((i + .5) / W - .5) * Math.PI * 2, x = ce * Math.cos(az), z = ce * Math.sin(az), d = Math.max(0, x * SUN.x + y * SUN.y + z * SUN.z), k = d ** 4
        for (let q = 0; q < 3; q++) c[q] = cool[q] + (warm[q] - cool[q]) * k
        if (y < 0) mixTo(c, .1, .11, .07, smooth(0, -.2, y))
        else {
          mixTo(c, .24 + k * .3, .36 + k * .12, .62, smooth(0, .32, y)); mixTo(c, .055, .12, .33, smooth(.2, .9, y))
          const u = x / (y + .13) * .15, v = z / (y + .13) * .15, n = cloud(u, v), n2 = cloud(u * 2.3 + .4, v * 2.3 + .1), den = n * .72 + n2 * .28
          const thick = smooth(.47, .66, den) * smooth(.01, .13, y), toSun = cloud(u + SUN.x * .025, v + SUN.z * .025) * .72 + n2 * .28
          const light = clamp(.55 + (den - toSun) * 7 - smooth(.6, .85, den) * .5, .08, 1), rim = d ** 14 * (1 - smooth(.3, .95, thick)) * thick * 9
          mixTo(c, .2 + light * (1.05 + k * 1.3) + rim, .23 + light * (.74 + k * .5) + rim * .68, .33 + light * .52 + rim * .36, thick * .94)
          const sunny = d ** 40 * .5 + d ** 350 * 3 + (d > .99985 ? 60 : 0), clearer = 1 - thick * .8
          c[0] += sunny * clearer; c[1] += sunny * .72 * clearer; c[2] += sunny * .4 * clearer
        }
        const o = (j * W + i) * 4; out[o] = half(c[0]); out[o + 1] = half(c[1]); out[o + 2] = half(c[2]); out[o + 3] = one
      }
    }
    const t = new T.DataTexture(out, W, H, T.RGBAFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = T.RepeatWrapping; t.needsUpdate = true
    return t
  }
  const skyTex = ultra ? goldenSky() : pixels(1536, 768, (c, px, py) => {
    const el = Math.PI * (.5 - (py + .5) / 768), az = ((px + .5) / 1536 - .5) * Math.PI * 2, y = Math.sin(el), x = Math.cos(el) * Math.cos(az), z = Math.cos(el) * Math.sin(az)
    c[0] = 195; c[1] = 211; c[2] = 219
    if (y < 0) return mixTo(c, 78, 92, 62, smooth(0, -.25, y))
    mixTo(c, 122, 168, 208, smooth(0, .3, y)); mixTo(c, 52, 104, 164, smooth(.2, .95, y))
    const u = x / (y + .16) * .17, v = z / (y + .16) * .17, n = cloud(u, v), thick = smooth(.5, .74, n) * smooth(.015, .2, y)
    const lit = clamp(.9 + (n - cloud(u + SUN.x * .02, v + SUN.z * .02)) * 2.2 - smooth(.66, .9, n) * .16, .76, 1)
    mixTo(c, 255 * lit, 253 * lit + 2, 246 * lit + 9, thick * .88)
    const d = Math.max(0, x * SUN.x + y * SUN.y + z * SUN.z)
    mixTo(c, 255, 246, 222, Math.min(1, d ** 10 * .2 + d ** 90 * .45 + d ** 1600))
  })
  {
    const g = new T.SphereGeometry(1500, 40, 24), uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
    const dome = new T.Mesh(g, new T.MeshBasicMaterial({ map: skyTex, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false }))
    dome.renderOrder = -1; dome.frustumCulled = false; dome.onBeforeRender = (r, s, cam) => { dome.matrixWorld.setPosition(cam.position); dome.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, dome.matrixWorld) }
    scene.add(dome)
    const pm = new T.PMREMGenerator(renderer), eq = skyTex.clone(); eq.needsUpdate = true; eq.mapping = T.EquirectangularReflectionMapping
    scene.environment = pm.fromEquirectangular(eq).texture; pm.dispose(); eq.dispose()
  }

  // patches of lighter and darker ground, so repeating textures don't look repeated
  const macroN = noise(256, 4, 5), macro = pixels(256, 256, (c, x, y, i) => { c[0] = c[1] = c[2] = smooth(.25, .75, macroN[i]) * 255 }, true)
  const patchy = (m, scale, amount) => {
    m.onBeforeCompile = (s) => {
      s.uniforms.macro = { value: macro }
      s.fragmentShader = 'uniform sampler2D macro;\n' + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= ${(1 - amount).toFixed(3)} + ${(amount * 2).toFixed(3)} * texture2D(macro, vMapUv * ${scale.toFixed(4)}).r;`)
    }
    m.customProgramCacheKey = () => `patchy${scale},${amount}`
    return m
  }

  // position on the track: distance s, metres right of centre, height
  const spot = (s, off, y = 0) => { const c = track[((Math.round(s / track.gap) % N) + N) % N]; return new T.Vector3(c.x - Math.sin(c.h) * off, c.y + y, c.z + Math.cos(c.h) * off) }
  const place = (s, off, y = 0) => { // the same, but smooth between samples
    const f = (((s / track.gap) % N) + N) % N, j = Math.floor(f), t = f - j, p = track[j], q = track[(j + 1) % N], h = p.h + wrap(q.h - p.h) * t
    return new T.Vector3(p.x + (q.x - p.x) * t - Math.sin(h) * off, p.y + (q.y - p.y) * t + y, p.z + (q.z - p.z) * t + Math.cos(h) * off)
  }

  // ---------- hills: the land takes its height from the nearest bits of track, then rolls off into the forest ----------
  function land(x, z) {
    let w = 0, y = 0, near = 1e9
    for (let i = 0; i < N; i += 2) { const d = (track[i].x - x) ** 2 + (track[i].z - z) ** 2, k = 1 / (d * d + 40); w += k; y += k * track[i].y; if (d < near) near = d }
    near = Math.sqrt(near)
    const far = clamp((near - 60) / 340, 0, 1)
    return [y / w + far * far * (3 - 2 * far) * (26 + 20 * Math.sin(x / 210 + 1) * Math.cos(z / 260) + 9 * Math.sin((x + z) / 95)), near]
  }
  // how far each side of the road belongs to this bit of track, so neighbouring bits never overlap
  const EDGE = 44, FLAT = 23.5
  const reach = [-1, 1].map((sd) => track.map((c) => {
    for (let o = 6; o < EDGE; o += 2) {
      const x = c.x - Math.sin(c.h) * o * sd, z = c.z + Math.cos(c.h) * o * sd
      for (let j = 0; j < N; j += 3) if ((track[j].x - x) ** 2 + (track[j].z - z) ** 2 < (o - 1.2) ** 2) return Math.max(5, o - 2)
    }
    return EDGE
  }))
  const room = reach.map((r) => r.map((_, i) => { let m = EDGE; for (let o = -2; o <= 2; o++) m = Math.min(m, r[(i + o + N) % N]); return m }))
  const heading = (s) => track[((Math.round(s / track.gap) % N) + N) % N].h

  // a strip along the track between two offsets
  function strip(i0, i1, a, b, y, mat, vScale = 12, across = false) { // across: the texture spans the strip once
    const h = (o, i, c) => typeof y === 'function' ? y(o, i) : c.y + y
    const pos = [], uv = [], ix = [], f = (o, i) => typeof o === 'function' ? o(i) : o
    for (let i = i0, n = 0; i <= i1; i++, n++) {
      const c = track[i % N], sx = -Math.sin(c.h), sz = Math.cos(c.h), l = f(a, i % N), r = f(b, i % N)
      pos.push(c.x + sx * l, h(l, i % N, c), c.z + sz * l, c.x + sx * r, h(r, i % N, c), c.z + sz * r)
      uv.push(across ? 0 : l / vScale, i * track.gap / vScale, across ? 1 : r / vScale, i * track.gap / vScale)
      if (i < i1) { const k = n * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
    g.setIndex(ix)
    const m = new T.Mesh(g, mat); m.receiveShadow = true; scene.add(m)
    return m
  }
  const quads = (list, mat) => { // list of [4 vectors, colour]
    const pos = [], col = [], c = new T.Color()
    for (const [q, hex, wear] of list) for (const k of [0, 1, 2, 0, 2, 3]) { c.set(hex).multiplyScalar(wear ? wear[k] : 1); { pos.push(q[k].x, q[k].y, q[k].z); col.push(c.r, c.g, c.b) } }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
    const m = new T.Mesh(g, mat || lam(0xffffff, { vertexColors: true, side: T.DoubleSide })); m.receiveShadow = true; scene.add(m)
    return m
  }

  // ---------- ground ----------
  const blades = noise(512, 64, 4), tufts = noise(512, 10, 4)
  const grassTex = pixels(512, 512, (c, x, y, i) => {
    const b = blades[i] * .62 + tufts[i] * .38, dry = smooth(.55, .8, tufts[(i * 7) % 262144])
    c[0] = 55 + b * 64 + dry * 24; c[1] = 73 + b * 71 + dry * 10; c[2] = 34 + b * 36 + dry * 6
  })
  const turf = patchy(lam(0xffffff, { map: grassTex }), .11, .24), wild = patchy(lam(0xffffff, { map: grassTex, vertexColors: true }), .11, .24)
  {
    const X0 = -1500, Z0 = -1900, STEP = 20, nx = 160, nz = 190, pos = [], uv = [], ix = [], tone = []
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = X0 + i * STEP, z = Z0 + j * STEP, [y, d] = land(x, z)
      pos.push(x, y - 3.2 * clamp((66 - d) / 22, 0, 1), z); uv.push(x / 9, z / 9) // tucked under the verges
      const f = smooth(48, 120, d), k0 = .86 + rnd() * .28; tone.push(1 - f * (1 - .4 * k0), 1 - f * (1 - .5 * k0), 1 - f * (1 - .46 * k0)) // forest floor
      if (i < nx && j < nz) { const k = j * (nx + 1) + i; ix.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2) }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(tone, 3)); g.setIndex(ix); g.computeVertexNormals()
    scene.add(new T.Mesh(g, wild))
  }
  // verges: level with the road as far as the barrier, then down to meet the land
  room.forEach((lim, k) => {
    const sd = k ? 1 : -1, flat = lim.map((m) => Math.min(m, FLAT)), meet = track.map((c, i) => land(c.x - Math.sin(c.h) * lim[i] * sd, c.z + Math.cos(c.h) * lim[i] * sd)[0] - (lim[i] === EDGE ? .9 : .1))
    const pair = (a, b) => k ? [a, b] : [b, a]
    const inner = (i) => sd * Math.min(flat[i], lim[i] < FLAT ? WIDTH / 2 + 1 : FLAT), outer = (i) => sd * lim[i]
    const high = (o, i) => Math.abs(o) > Math.abs(inner(i)) + .01 ? meet[i] : track[i].y - .07
    strip(0, N, ...pair(sd * (WIDTH / 2 - .5), inner), high, turf, 9)
    strip(0, N, ...pair(inner, outer), high, turf, 9)
  })

  const bend = track.map((_, i) => { let k = 0; for (let o = -6; o <= 6; o++) k += track[(i + o + N) % N].k; return k / 13 })
  const near = (i, r, f) => { let m = 0; for (let o = -r; o <= r; o++) m = Math.max(m, f(bend[(i + o + N) % N])); return m }
  // tarmac run-off grows on the outside of every bend
  const grow = (sg) => { const raw = bend.map((_, i) => near(i, 12, (k) => clamp((k * sg - .003) / .006, 0, 1))); return raw.map((_, i) => { let s = 0; for (let o = -10; o <= 10; o++) s += raw[(i + o + N) % N]; return Math.max(0, Math.min(s / 21 * 13, room[sg > 0 ? 0 : 1][i] - WIDTH / 2 - KERB - 1)) }) }
  const runL = grow(1), runR = grow(-1)
  // tarmac: fine stones, a slight sheen towards the sun, and faint seams
  const grit = noise(512, 128, 3, 1, .7), worn = noise(512, 6, 5), stones = grit.map((v, i) => v * .8 + worn[i] * .2)
  const tar = (base, warm) => pixels(512, 512, (c, x, y, i) => {
    const v = base + (grit[i] - .5) * 74 + (worn[i] - .5) * 16 + (grit[(i * 5 + 91) % 262144] > .73 ? 20 : 0) - (y < 2 ? 14 : 0)
    c[0] = v + warm; c[1] = v; c[2] = v + 2 - warm
  })
  const roadTex = tar(76, 1), padTex = tar(112, 3)
  // High gets a rough, light-catching surface; Medium gets the same picture without the bumps
  const damp = (m, most) => { // Ultra: puddles and a damp film. How wet each spot is goes in the alpha channel, for the reflections.
    m.onBeforeCompile = (s) => {
      s.uniforms.macro = { value: macro }
      s.fragmentShader = 'uniform sampler2D macro;\nfloat wet;\n' + s.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          float m1 = texture2D(macro, vMapUv * .13).r, m2 = texture2D(macro, vMapUv * .047 + .3).r, m3 = texture2D(macro, vMapUv * .61).r;
          diffuseColor.rgb *= .84 + .32 * m1;
          wet = ${most.toFixed(2)} * clamp(smoothstep(.5, .78, m2 * .7 + m3 * .3) + .38 * smoothstep(.15, .6, m1 * .5 + m2 * .5), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))) * vec3(.9, 1.0, 1.04), step(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)), .06)) * (1.0 - .55 * wet);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .07, smoothstep(.1, .85, wet));')
        .replace('#include <normal_fragment_maps>', 'vec3 calm = normal;\n#include <normal_fragment_maps>\n normal = normalize(mix(normal, calm, smoothstep(.2, .8, wet)));')
        .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = 1.0 - wet;')
    }
    m.customProgramCacheKey = () => 'damp' + most
    return m
  }
  const surface = (map, sheen) => ultra ? damp(new T.MeshStandardMaterial({ map, normalMap: bumps(stones, 512, 3.2), normalScale: new T.Vector2(.28, .28), roughness: sheen, envMapIntensity: .7 }), sheen > .85 ? .75 : 1) : patchy(high ? new T.MeshStandardMaterial({ map, normalMap: bumps(stones, 512, 3.2), normalScale: new T.Vector2(.55, .55), roughness: sheen, envMapIntensity: .35 }) : lam(0xffffff, { map }), .13, .09)
  const road = surface(roadTex, .8), pad = surface(padTex, .9)
  strip(0, N, (i) => -WIDTH / 2 - KERB - runL[i], -WIDTH / 2, -.03, pad, 7)
  strip(0, N, WIDTH / 2, (i) => WIDTH / 2 + KERB + runR[i], -.03, pad, 7)
  const layer = (o) => new T.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, ...o })
  { // grass and dirt creeping over the edges
    const n = noise(128, 12, 4), fray = layer({ map: pixels(128, 128, (c, x, y, i) => { const d = Math.abs(x / 127 - .5) * 2; c[0] = 96; c[1] = 98; c[2] = 62; c[3] = 225 * smooth(.35, .62, n[i] + .32 - d * .62) }) })
    strip(0, N, (i) => -WIDTH / 2 - KERB - runL[i] - .9, (i) => -WIDTH / 2 - KERB - runL[i] + .5, -.02, fray, 5, true)
    strip(0, N, (i) => WIDTH / 2 + KERB + runR[i] - .5, (i) => WIDTH / 2 + KERB + runR[i] + .9, -.02, fray, 5, true)
  }
  const stripe = (from, col) => { // painted run-off lines, like the ones on the portfolio
    const m = lam(col, { side: T.DoubleSide })
    strip(0, N, (i) => -WIDTH / 2 - KERB - Math.min(runL[i], from + 1.1), (i) => -WIDTH / 2 - KERB - Math.min(runL[i], from), -.015, m)
    strip(0, N, (i) => WIDTH / 2 + KERB + Math.min(runR[i], from), (i) => WIDTH / 2 + KERB + Math.min(runR[i], from + 1.1), -.015, m)
  }
  stripe(3.5, 0xa8101f); stripe(6, 0xd9b010); stripe(8.5, 0xa8101f)

  strip(0, N, -WIDTH / 2, WIDTH / 2, 0, road, 7)
  // dark rubber where everybody drives
  const mid = line.map((p, i) => { const c = track[i]; return -Math.sin(c.h) * (p.x - c.x) + Math.cos(c.h) * (p.z - c.z) })
  const streak = noise(128, 24, 3, .08), rubber = layer({ map: pixels(128, 128, (c, x, y, i) => {
    const u = x / 127, tyre = Math.exp(-(((u - .34) / .09) ** 2)) + Math.exp(-(((u - .66) / .09) ** 2))
    c[0] = c[1] = 8; c[2] = 10; c[3] = 255 * Math.min(.5, (Math.sin(u * Math.PI) ** 1.5 * .2 + tyre * .2) * (.55 + streak[i] * .9))
  }) })
  strip(0, N, (i) => mid[i] - 2.9, (i) => mid[i] + 2.9, .012, rubber, 40, true)
  const white = lam(0xdcdcd8)
  strip(0, N, -WIDTH / 2, -WIDTH / 2 + .28, .02, white); strip(0, N, WIDTH / 2 - .28, WIDTH / 2, .02, white)

  // kerbs
  const kerbs = []
  for (let i = 0; i < N; i++) if (near(i, 5, Math.abs) > .0045) for (const sd of [-1, 1]) {
    const a = i * track.gap, half = track.gap / 2
    const e = place
    for (const n of [0, 1]) { const s = a + n * half; kerbs.push([[e(s, sd * WIDTH / 2, .02), e(s + half, sd * WIDTH / 2, .02), e(s + half, sd * (WIDTH / 2 + KERB), .1), e(s, sd * (WIDTH / 2 + KERB), .1)], n ? 0xe4e2dc : 0xb80d1e, [.62 + rnd() * .2, .62 + rnd() * .2, .9 + rnd() * .1, .9 + rnd() * .1]]) }
  }
  quads(kerbs)

  // start line and grid
  const paint = [], sq = WIDTH / 14, at = (s, o) => place(s, o, .025)
  const slab = (s0, s1, o0, o1, col = 0xd9d9d5) => paint.push([[at(s0, o0), at(s1, o0), at(s1, o1), at(s0, o1)], col])
  for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) slab(r * sq, (r + 1) * sq, -WIDTH / 2 + i * sq, -WIDTH / 2 + (i + 1) * sq, (r + i) % 2 ? 0xe2e2de : 0x15151a)
  for (let i = 0; i < 20; i++) { const s = -8 - i * 8, o = i % 2 ? 3.4 : -3.4; slab(s, s + .25, o - 1.4, o + 1.4); slab(s - 2, s, o - 1.4, o - 1.2); slab(s - 2, s, o + 1.2, o + 1.4) }
  quads(paint)

  // ---------- barriers, trees, buildings ----------
  const clear = (x, z, r) => { for (let i = 0; i < N; i += 4) if ((track[i].x - x) ** 2 + (track[i].z - z) ** 2 < r * r) return false; return true }
  const wall = []
  // [distance, metres right of centre, length]
  const STANDS = [[30, -31, 150], [300, -32, 60], [870, 33, 80], [1060, -34, 70], [2220, -33, 60], [3760, 34, 90], [4950, -33, 60], [6480, -33, 60], [-20, 36, 190]]
  for (const sd of [-1, 1]) for (let i = 0; i < N; i += 2) {
    const o = sd * (WALL + 1.6), a = spot(i * track.gap, o, -.4), b = spot((i + 2) * track.gap, o, -.4)
    if (!clear(a.x, a.z, 21) || !clear(b.x, b.z, 21)) continue // no room, such as inside a hairpin or beside another part of the lap
    const s = i * track.gap, fenced = STANDS.some(([m, off, len]) => Math.sign(off) === sd && Math.abs(wrap((s - m) / LAP * Math.PI * 2) / Math.PI / 2 * LAP) < len / 2 + 22)
    wall.push({ a, b, s, sd, fenced, tint: (i / 2) % 24 < 2 ? 0xc02030 : 0xffffff })
  }
  // upright panels between pairs of points, with a texture running along them
  function panels(list, lo, hi, metres, mat, lean = 0) {
    const pos = [], uv = [], nor = [], col = [], c = new T.Color()
    for (const { a, b, s, sd, tint } of list) {
      const h = heading(s), nx = Math.sin(h) * sd, nz = -Math.cos(h) * sd, u0 = s / metres, u1 = (s + track.gap * 2) / metres, q = [[a, u0, 0], [b, u1, 0], [b, u1, 1], [a, u0, 1]]
      c.set(tint)
      for (const k of [0, 1, 2, 0, 2, 3]) { const [p, u, v] = q[k]; pos.push(p.x + nx * lean, p.y + (v ? hi : lo), p.z + nz * lean); uv.push(sd < 0 ? u : -u, v); nor.push(nx * .9, .44, nz * .9); col.push(c.r, c.g, c.b) }
    }
    const g = new T.BufferGeometry()
    for (const [k, v, n] of [['position', pos, 3], ['uv', uv, 2], ['normal', nor, 3], ['color', col, 3]]) g.setAttribute(k, new T.Float32BufferAttribute(v, n))
    const m = new T.Mesh(g, mat); scene.add(m); return m
  }
  const steel = canvasTex(128, 64, (g) => { // two rounded rails bolted to posts
    const r = g.createLinearGradient(0, 0, 0, 64)
    ;[[0, '#d4d8da'], [.07, '#b3b8bb'], [.2, '#6c7275'], [.27, '#c3c8ca'], [.38, '#8b9194'], [.46, '#3d4144'], [.5, '#cdd1d3'], [.62, '#a2a8ab'], [.72, '#5d6366'], [.78, '#b5babc'], [.92, '#6a7073'], [1, '#2e3133']].forEach(([a, c]) => r.addColorStop(a, c))
    g.fillStyle = r; g.fillRect(0, 0, 128, 64); g.fillStyle = 'rgba(30,32,34,.55)'; g.fillRect(58, 0, 9, 64); g.fillStyle = '#e2e5e6'; g.fillRect(61, 14, 3, 3); g.fillRect(61, 42, 3, 3)
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(70,58,44,${rnd() * .16})`; g.fillRect(rnd() * 128, rnd() * 64, 2 + rnd() * 14, 1 + rnd() * 3) }
  })
  panels(wall, 0, 1.6, 4, new T.MeshLambertMaterial({ map: steel, vertexColors: true, side: T.DoubleSide }))
  const mesh = canvasTex(64, 64, (g) => { g.strokeStyle = 'rgba(150,156,160,.85)'; g.lineWidth = 2.2; for (let i = -64; i < 128; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke() } g.fillStyle = 'rgba(120,126,130,1)'; g.fillRect(0, 0, 64, 4) }, 5, 3)
  panels(wall.filter((w) => w.fenced), 1.6, 4.6, 5, new T.MeshBasicMaterial({ map: mesh, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false }))
  { // soft shade where the barrier meets the grass
    const pos = [], uv = []
    for (const { a, b, s, sd } of wall) {
      const nx = Math.sin(heading(s)) * sd * 1.5, nz = -Math.cos(heading(s)) * sd * 1.5, q = [[a.x, a.y, a.z, 0], [b.x, b.y, b.z, 0], [b.x + nx, b.y, b.z + nz, 1], [a.x + nx, a.y, a.z + nz, 1]]
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][1] + .37, q[k][2]); uv.push(q[k][3], .5) }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    scene.add(new T.Mesh(g, layer({ side: T.DoubleSide, map: canvasTex(32, 4, (c) => { const r = c.createLinearGradient(0, 0, 32, 0); r.addColorStop(0, 'rgba(10,14,8,.6)'); r.addColorStop(1, 'rgba(10,14,8,0)'); c.fillStyle = r; c.fillRect(0, 0, 32, 4) }) })))
  }

  const seats = STANDS.flatMap(([s, o, len]) => Array.from({ length: 9 }, (_, i) => spot(s + (i / 8 - .5) * (len + 30), o * 1.1)))
  const spots = [], many = ultra ? 13000 : high ? 7600 : 4200
  for (let tries = 0; spots.length < many && tries < many * 5; tries++) {
    const s = rnd() * LAP, p = spot(s, (rnd() < .5 ? -1 : 1) * (34 + rnd() ** 1.7 * 210))
    if (clear(p.x, p.z, 33) && seats.every((q) => q.distanceToSquared(p) > 700)) spots.push(p)
  }
  for (let tries = 0; ultra && spots.length < 21000 && tries < 40000; tries++) { // forest over the hills beyond
    const s = spot(rnd() * LAP, (rnd() < .5 ? -1 : 1) * (150 + rnd() * 480))
    if (clear(s.x, s.z, 120)) spots.push(s)
  }
  const spruce = (hue, light) => canvasTex(256, 512, (g) => { // painted branch by branch, from the ground up
    g.lineCap = 'round'; g.fillStyle = '#2c2219'; g.fillRect(123, 440, 10, 72)
    for (let k = 0; k <= 44; k++) {
      const u = k / 44, y = 474 - u * 452, w = (1 - u) ** .85 * 116 * (.84 + rnd() * .22) + 3
      for (let i = 0, n = 10 + w * .62; i < n; i++) {
        const d = (rnd() * 2 - 1), x = d * w, drop = 8 + Math.abs(d) * 20 * (1 - u * .6), tip = Math.abs(d)
        g.strokeStyle = `hsl(${hue + rnd() * 16},${18 + rnd() * 12}%,${light * 1.18 * (.5 + tip * .5 + rnd() * .45) + (d > 0 ? light * .12 : 0)}%)`
        g.lineWidth = 2 + rnd() * 3.6 * (1 - u * .5)
        g.beginPath(); g.moveTo(128 + x * .35, y - 6); g.quadraticCurveTo(128 + x * .8, y - 2, 128 + x, y + drop * (.6 + rnd() * .7)); g.stroke()
      }
    }
  })
  const beech = ultra ? null : canvasTex(256, 512, (g) => {
    g.fillStyle = '#4a4034'; g.fillRect(121, 330, 14, 182)
    for (let k = 0; k < 1500; k++) {
      const u = k / 1500, a = rnd() * 6.283, q = Math.sqrt(rnd()), x = 128 + Math.cos(a) * q * 112, y = 214 + Math.sin(a) * q * 196, up = clamp((410 - y) / 400, 0, 1)
      g.fillStyle = `hsl(${76 + rnd() * 22},${24 + rnd() * 14}%,${12 + up * 15 * (.35 + u) + rnd() * 8 + (x > 128 ? 2 : 0)}%)`
      g.beginPath(); g.ellipse(x, y, 5 + rnd() * 11, 4 + rnd() * 7, rnd() * 3, 0, 6.3); g.fill()
    }
  })
  // each tree is one picture that turns to face you: two triangles instead of fifty-six
  const facing = (map) => {
    map.wrapS = map.wrapT = T.ClampToEdgeWrapping
    const m = new T.MeshBasicMaterial({ map, alphaTest: .4, toneMapped: false })
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        vec3 upV = normalize(viewMatrix[1].xyz), sideV = normalize(cross(upV, -mvPosition.xyz));
        mvPosition.xyz += sideV * position.x * length(instanceMatrix[0].xyz) + upV * position.y * length(instanceMatrix[1].xyz);
        gl_Position = projectionMatrix * mvPosition;`)
    }
    m.customProgramCacheKey = () => 'facing'
    return m
  }
  const KINDS = ultra ? [] : [[spruce(100, 24), 8, 16], [spruce(86, 28), 7.4, 17], [spruce(116, 21), 8.6, 15], [beech, 11.5, 14]]
  const m4 = new T.Matrix4(), col = new T.Color(), groves = KINDS.map(() => [])
  if (!ultra) for (const p of spots) { const k = .72 + rnd() * .75, n = Math.floor(rnd() * 3.55); p.y = land(p.x, p.z)[0] - 1; groves[n].push([p, k, k * (.85 + rnd() * .35), .78 + rnd() * .4]) }
  const woods = groves.map((list, n) => {
    const [map, w, h] = KINDS[n], g = new T.PlaneGeometry(w, h).translate(0, h / 2, 0), mesh = new T.InstancedMesh(g, facing(map), list.length)
    list.forEach(([p, kx, ky, shade], i) => { m4.makeScale(kx, ky, kx).setPosition(p); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setRGB(shade * (.94 + rnd() * .12), shade, shade * (.9 + rnd() * .12))) })
    mesh.frustumCulled = false; scene.add(mesh)
    return mesh
  })
  const wind = { value: 0 }, flora = ultra && (await import('./flora-ultra.js')).makeFlora({ T, renderer, SUN, wind })
  if (ultra) {
    const { mesh, solid } = flora.forest(spots, (x, z) => land(x, z)[0], (x, z) => clear(x, z, 34) && seats.every((q) => (q.x - x) ** 2 + (q.z - z) ** 2 > 420))
    scene.add(mesh); woods.push(mesh); groves.push(solid)
  }
  if (!ultra) { // their shadows, lying along the slope away from the sun
    const pic = canvasTex(64, 128, (g) => { for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(8,14,10,.13)'; const e = k * 2.4; g.beginPath(); g.moveTo(32, 4 + e * 2); g.quadraticCurveTo(62 - e, 92, 58 - e, 120 - e * .5); g.lineTo(6 + e, 120 - e * .5); g.quadraticCurveTo(2 + e, 92, 32, 4 + e * 2); g.fill() } })
    const flat = Math.hypot(SUN.x, SUN.z), dx = -SUN.x / flat, dz = -SUN.z / flat, X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), O = new T.Vector3()
    const list = groves.flat().map(([p, kx, ky]) => [p, kx, ky]).filter(([p]) => !clear(p.x, p.z, high ? 130 : 80))
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -.5), layer({ map: pic, polygonOffsetFactor: -4, polygonOffsetUnits: -60 }), list.length)
    const up = (x, z) => land(x, z)[0]
    list.forEach(([p, kx, ky], i) => {
      const L = ky * 15 * flat / SUN.y, w = kx * 7.5, y0 = p.y + 1
      Z.set(-dx * L, y0 - up(p.x + dx * L, p.z + dz * L), -dz * L); X.set(-dz * w, 0, dx * w); X.y = (up(p.x + X.x / 2, p.z + X.z / 2) - y0) * 2
      Y.crossVectors(Z, X).normalize(); O.set(p.x, y0 + .3, p.z); m4.makeBasis(X, Y, Z).setPosition(O); mesh.setMatrixAt(i, m4)
    })
    mesh.frustumCulled = false; scene.add(mesh)
  }
  let crowns // from overhead a picture would show its edge, so that camera gets solid trees, built the first time it's used
  function overhead(on) {
    if (on && !crowns) {
      const parts = [new T.ConeGeometry(3.6, 6, 9).translate(0, 4.6, 0), new T.ConeGeometry(2.9, 6, 9).translate(0, 7.6, 0), new T.ConeGeometry(1.9, 6, 9).translate(0, 10.8, 0)]
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(parts.flatMap((p) => [...p.toNonIndexed().attributes.position.array]), 3)); g.computeVertexNormals()
      const list = groves.flat().slice(0, 4600); crowns = new T.InstancedMesh(g, lam(0xffffff), list.length)
      list.forEach(([p, kx, ky, shade], i) => { m4.makeRotationY(i).scale(new T.Vector3(kx, ky, kx)).setPosition(p); crowns.setMatrixAt(i, m4); crowns.setColorAt(i, col.setHSL(.27 + (i % 7) * .008, .34, .1 * shade + .03)) })
      crowns.frustumCulled = false; scene.add(crowns)
    }
    if (crowns) crowns.visible = on
    for (const w of woods) w.visible = !on
  }

  const sign = (text, bg, fg, w = 512, h = 128, size = 84) => new T.MeshBasicMaterial({ map: canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = `italic 900 ${size}px Archivo, "Arial Black", Arial, sans-serif`; g.fillText(text, w / 2, h / 2 + 4, w * .92)
  }) })
  await Promise.race([document.fonts.load('italic 900 80px Archivo'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {})
  // High only: real tufts of grass beside the road, in chunks so only the ones near you are ever drawn
  const lawns = [], CH = 50
  if (high && !ultra) {
    const tuft = canvasTex(128, 64, (g) => {
      g.lineCap = 'round'
      for (let i = 0; i < 150; i++) { const x = 8 + rnd() * 112, y = 14 + rnd() * 40, l = (rnd() - .5) * 18; g.strokeStyle = `hsl(${70 + rnd() * 26},${24 + rnd() * 12}%,${27 + rnd() * 20}%)`; g.lineWidth = 1 + rnd() * 1.6; g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x, (64 + y) / 2, x + l, y); g.stroke() }
    })
    const mat = facing(tuft), g = new T.PlaneGeometry(1.1, .42).translate(0, .19, 0)
    for (let c = 0; c * CH < N; c++) {
      const list = []
      for (let k = 0; k < 2600; k++) {
        const i = c * CH + rnd() * CH, n = Math.floor(i) % N, sd = rnd() < .5 ? -1 : 1, e = WIDTH / 2 + KERB + (sd < 0 ? runL : runR)[n] + .35 + rnd() ** 1.5 * 11
        if (e < Math.min(FLAT, room[sd < 0 ? 0 : 1][n]) - .3) list.push(place(i * track.gap, sd * e, -.08))
      }
      if (!list.length) continue
      const m = new T.InstancedMesh(g, mat, list.length)
      list.forEach((p, i) => { const s = .6 + rnd() * .75, v = .84 + rnd() * .36; m4.makeScale(s, s, s).setPosition(p); m.setMatrixAt(i, m4); m.setColorAt(i, col.setRGB(v, v, v)) })
      m.frustumCulled = false; m.userData.c = c; scene.add(m); lawns.push(m)
    }
  }
  const chunks = Math.ceil(N / CH)
  const near2 = (i, top) => { for (const m of lawns) { const d = (m.userData.c - Math.floor(i / CH) + chunks) % chunks; m.visible = !top && (d <= 3 || d === chunks - 1) } }

  let walked = null
  if (ultra) {
    const LEN = 12, total = Math.ceil(N / LEN)
    const turn = flora.meadow(scene, (c, each, rnd, put) => {
      for (let k = 0; k < each; k++) {
        const f = c * LEN + rnd() * LEN, n = Math.floor(f) % N, sd = rnd() < .5 ? -1 : 1, e0 = WIDTH / 2 + KERB + (sd < 0 ? runL : runR)[n] + .3, e1 = Math.min(FLAT, room[sd < 0 ? 0 : 1][n]) - .3
        const e = e0 + rnd() ** 1.35 * (e1 - e0); if (e1 <= e0) continue
        const t = f - Math.floor(f), p = track[n], q = track[(n + 1) % N], h = p.h + wrap(q.h - p.h) * t
        put(p.x + (q.x - p.x) * t - Math.sin(h) * sd * e, p.y + (q.y - p.y) * t - .07, p.z + (q.z - p.z) * t + Math.cos(h) * sd * e, Math.abs(WALL + 1.6 - e))
      }
    }, 13000, 6)
    walked = (i, top) => { const c = Math.floor(i / LEN); turn([-1, 0, 1, 2, 3, 4].map((d) => (c + d + total) % total), !top) }
  }

  // everything built from one material is joined into a single mesh, which keeps the graphics card's to-do list short
  const pile = new Map()
  function put(mat, geo, m) {
    const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(m), p = pile.get(mat) || { position: [], normal: [], uv: [] }
    for (const k in p) p[k].push(g.attributes[k].array)
    pile.set(mat, p)
  }
  const joined = (p) => {
    const g = new T.BufferGeometry()
    for (const k in p) { const all = new Float32Array(p[k].reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of p[k]) { all.set(a, o); o += a.length } g.setAttribute(k, new T.BufferAttribute(all, k === 'uv' ? 2 : 3)) }
    return g
  }
  const boxAt = (l, h, w, x, y, z) => new T.BoxGeometry(l, h, w).translate(x, y, z)
  const flat4 = (q, uv) => { const g = new T.BufferGeometry(), k = [0, 1, 2, 0, 2, 3]; g.setAttribute('position', new T.Float32BufferAttribute(k.flatMap((i) => q[i]), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(k.flatMap((i) => uv[i]), 2)); g.computeVertexNormals(); return g }
  const concrete = lam(0x8f9193), dark = lam(0x33363c), roof = lam(0xe6e8ea), beamM = lam(0x7c8288)
  const fans = lam(0xffffff, { side: T.DoubleSide, map: canvasTex(1024, 512, (g) => { // rows of people in team colours
    g.fillStyle = '#3a3d44'; g.fillRect(0, 0, 1024, 512)
    const shirts = ['#b3202c', '#c8313a', '#8e1420', '#e8e6df', '#d9d4c8', '#e0b52a', '#20242c', '#2f4d7a', '#5c6470', '#c4612c'], skin = ['#e0b394', '#c98f6c', '#8d5a3c', '#f0c8a8', '#6b432c'], hair = ['#2a1d14', '#4a3222', '#15110e', '#8a6a40', '#b3202c', '#b3202c']
    for (let row = 0; row < 13; row++) {
      const y = row * 39.4
      g.fillStyle = '#6d7178'; g.fillRect(0, y + 33, 1024, 6.4); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y + 28, 1024, 5)
      for (let i = 0; i < 46; i++) {
        if (rnd() < .09) continue
        const x = i * 22.26 + rnd() * 5, j = y + rnd() * 5, pick = (a) => a[Math.floor(rnd() * a.length)]
        g.fillStyle = pick(shirts); g.beginPath(); g.roundRect(x + 2, j + 13, 17, 20, 6); g.fill()
        g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + 2, j + 24, 17, 9)
        g.fillStyle = pick(skin); g.beginPath(); g.arc(x + 10.5, j + 8, 5.2, 0, 6.3); g.fill()
        g.fillStyle = pick(hair); g.beginPath(); g.arc(x + 10.5, j + 6.600, 5.4, 3.14, 6.28); g.fill()
      }
    }
  }) })
  const front = lam(0xffffff, { map: canvasTex(512, 256, (g) => { // pit building: garages below, glass above
    g.fillStyle = '#d5d8da'; g.fillRect(0, 0, 512, 256)
    g.fillStyle = '#28333f'; g.fillRect(0, 26, 512, 60); g.fillStyle = 'rgba(170,205,230,.35)'; for (let i = 0; i < 16; i++) g.fillRect(i * 32 + 3, 29, 26 * rnd() + 2, 54)
    g.fillStyle = '#9aa0a5'; for (let i = 0; i < 17; i++) g.fillRect(i * 32 - 1, 26, 2, 60)
    g.fillStyle = '#a5121f'; g.fillRect(0, 96, 512, 16)
    for (let i = 0; i < 4; i++) { const r = g.createLinearGradient(0, 122, 0, 200); r.addColorStop(0, '#0f1114'); r.addColorStop(1, '#3d4248'); g.fillStyle = r; g.fillRect(i * 128 + 10, 122, 108, 78) }
    g.fillStyle = '#7d8286'; g.fillRect(0, 200, 512, 56)
  }) })
  function pieces(s, off, len, fn) { // short sections that step up the hill, with footings below ground
    const n = Math.max(1, Math.round(len / 16)), l = len / n
    for (let i = 0; i < n; i++) {
      const at = s + (i + .5) * l - len / 2, p = spot(at, off)
      if (clear(p.x, p.z, WALL)) fn(l, new T.Matrix4().makeRotationY(-heading(at)).setPosition(p))
    }
  }
  STANDS.slice(0, -1).forEach(([s, off, len]) => pieces(s, off, len, (l, m) => {
    const sg = Math.sign(off), a = l / 2 + .05, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], seats4 = [[-a, 1.7, 0], [a, 1.7, 0], [a, 10.4, sg * 14], [-a, 10.4, sg * 14]]
    put(fans, sg > 0 ? flat4([seats4[3], seats4[2], seats4[1], seats4[0]], [uv[3], uv[2], uv[1], uv[0]]) : flat4(seats4, uv), m)
    put(concrete, boxAt(l + .1, 6.7, .4, 0, -1.65, 0), m); put(dark, boxAt(l + .1, 15.6, .3, 0, 2.7, sg * 14.1), m)
    for (const o of [-1, 1]) put(dark, new T.ExtrudeGeometry(new T.Shape([[0, -5], [14, -5], [14, 10.3], [0, 1.6]].map(([x, y]) => new T.Vector2(x * sg, y))), { depth: .15, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(o * (a - .1), 0, 0), m)
    put(roof, new T.BoxGeometry(l + .1, .3, 14.5).rotateX(sg * -.07).translate(0, 14.6, sg * 8.2), m)
    put(beamM, boxAt(.3, 4.4, .3, 0, 12.5, sg * 13.8), m); put(beamM, boxAt(.22, .5, 14, 0, 14.2, sg * 8), m); put(beamM, boxAt(.16, 8, .16, a - .3, 10.5, sg * 6), m)
  }))
  pieces(-20, 36, 190, (l, m) => { put(front, boxAt(l + .1, 9, 15, 0, 3.2, 0), m); put(roof, boxAt(l + .1, .5, 17, 0, 7.9, -.6), m) })
  const banner = canvasTex(1024, 48, (g) => {
    g.fillStyle = '#101114'; g.fillRect(0, 0, 1024, 48); g.fillStyle = '#b3101f'; g.fillRect(340, 0, 342, 48)
    g.fillStyle = '#eceae4'; g.font = 'italic 900 32px Archivo, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('BHAVYA PATEL', 170, 26); g.fillText('HOT LAP', 511, 26); g.fillText('SPA-FRANCORCHAMPS', 853, 26, 320)
  })
  panels(wall.filter((w) => w.fenced).map((w) => ({ ...w, tint: 0xffffff })), .55, 1.5, 24, lam(0xffffff, { map: banner, side: T.DoubleSide }), .12)

  function bridge(s, text, bg, fg) {
    const h = heading(s), g = new T.Group(), face = sign(text, bg, fg, 1024, 96, 76), side = lam(0x1a1a1e)
    const beam = new T.Mesh(new T.BoxGeometry(1.4, 2.4, WIDTH + 12), [face, face, side, side, side, side]); beam.position.y = 9.6
    for (const o of [-1, 1]) { const post = new T.Mesh(new T.BoxGeometry(1, 9, 1), side); post.position.set(0, 4.5, o * (WIDTH / 2 + 5)); g.add(post) }
    g.add(beam); g.position.copy(spot(s, 0)); g.rotation.y = -h; scene.add(g)
  }
  for (const [mat, p] of pile) scene.add(new T.Mesh(joined(p), mat))
  bridge(9, 'BHAVYA PATEL  HOT LAP', '#0d0d0f', '#ffffff')
  bridge(1700, 'FORZA FERRARI', '#d5001c', '#ffffff')
  bridge(5480, 'SPA-FRANCORCHAMPS', '#ffe100', '#121214')

  // braking boards before every heavy stop
  const boards = [150, 100, 50].map((n) => sign(String(n), '#ffffff', '#121214', 128, 128, 66))
  for (let i = 0, prevStop = -999; i < N; i++) {
    const v = line[i].v, dip = [-14, -7, 7, 14].every((o) => line[(i + o + N) % N].v >= v) && line[(i - 60 + N) % N].v - v > 24
    if (!dip) continue
    const clash = (i - prevStop) * track.gap < 220 // second half of a chicane: one set of boards is enough
    prevStop = i
    if (clash) continue
    const outside = bend[i] > 0 ? -1 : 1
    ;[150, 100, 50].forEach((d, n) => {
      const s = i * track.gap - d - 12, p = spot(s, outside * (WIDTH / 2 + 4)), m = new T.Mesh(new T.BoxGeometry(.2, 2, 2), boards[n])
      m.position.set(p.x, p.y + 1.9, p.z); m.rotation.y = -heading(s); scene.add(m)
      const leg = new T.Mesh(new T.BoxGeometry(.2, 1, .2), beamM); leg.position.set(p.x, p.y + .5, p.z); scene.add(leg)
    })
    i += 14
  }

  // ==================== the car ====================
  const glow = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(.55, 'rgba(0,0,0,.5)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
  function buildCar(ghost) {
    const see = ghost && new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .22, depthWrite: false })
    // High gives the paint a layer of clear lacquer
    const paint = (o) => see || (high ? new T.MeshPhysicalMaterial({ roughness: .5, metalness: 0, clearcoat: .6, clearcoatRoughness: .08, envMapIntensity: .5, ...o }) : new T.MeshStandardMaterial({ roughness: .36, envMapIntensity: .5, ...o }))
    const plain = (color, roughness, metalness = 0) => see || new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: .8 })
    const red = paint({ color: 0xa3000c }), black = plain(0x121315, .38), metal = plain(0x8a8d92, .35, .8), tyre = plain(0x141416, .82), visor = plain(0x0a0a10, .1, .5), helmet = paint({ color: 0xe8b800 })
    const RED = '#a3000c'
    const noseArt = !ghost && paint({ map: canvasTex(1024, 512, (g) => { // x runs from tail to nose, y wraps round the body with the top at 384
      g.fillStyle = RED; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#101114'; g.fillRect(0, 60, 1024, 136)
      g.fillStyle = '#ececea'; g.beginPath(); g.moveTo(300, 344); g.lineTo(720, 374); g.lineTo(720, 394); g.lineTo(300, 424); g.fill()
      g.save(); g.translate(790, 384); g.rotate(Math.PI / 2); g.fillStyle = '#fff'; g.font = 'italic 900 92px Archivo, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BP', 0, 4); g.restore()
    }) })
    const coverArt = !ghost && paint({ map: canvasTex(512, 256, (g) => { g.fillStyle = '#ececea'; g.fillRect(0, 0, 512, 256); g.fillStyle = RED; g.fillRect(0, 0, 512, 132); g.fillRect(0, 252, 512, 4); g.fillRect(0, 176, 512, 32); g.fillRect(0, 0, 150, 256) }) })
    const podArt = !ghost && paint({ map: canvasTex(512, 256, (g) => { g.fillStyle = RED; g.fillRect(0, 0, 512, 256); g.fillStyle = '#101114'; g.fillRect(0, 30, 512, 62); g.fillStyle = '#ececea'; g.fillRect(150, 176, 330, 9); g.fillStyle = '#e8b800'; g.fillRect(190, 192, 290, 5) }) })
    const car = new T.Group(), shell = new T.Group(); car.add(shell)
    const pile = new Map()
    const add = (mat, geo) => { const g = geo.index ? geo.toNonIndexed() : geo, m = see || mat, p = pile.get(m) || { position: [], normal: [], uv: [] }; for (const k in p) p[k].push(g.attributes[k].array); pile.set(m, p) }
    // a smooth body stretched over cross-sections: [x, half width, bottom, top, squareness, sideways offset]
    const loft = (mat, key, cuts = 5, around = 28) => {
      const rows = [], at = (i) => key[clamp(i, 0, key.length - 1)]
      for (let i = 0; i < key.length - 1; i++) for (let c = 0; c < cuts + (i === key.length - 2); c++) {
        const t = c / cuts, a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2)
        rows.push(b.map((v, j) => .5 * (2 * v + (d[j] - a[j]) * t + (2 * a[j] - 5 * v + 4 * d[j] - e[j]) * t * t + (3 * v - a[j] - 3 * d[j] + e[j]) * t ** 3)))
      }
      const pos = [], uv = [], ix = [], X0 = key[0][0], X1 = at(99)[0], w1 = around + 1
      const ends = [[...rows[0]], ...rows, [...rows.at(-1)]]
      ends.forEach((s, i) => { const cap = i === 0 || i === ends.length - 1, [x, w, lo, hi, sq, z] = s, e = 2 / sq, k = cap ? .001 : 1
        for (let j = 0; j <= around; j++) { const a = j / around * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); pos.push(x, (lo + hi) / 2 + Math.sign(n) * Math.abs(n) ** e * (hi - lo) / 2 * k, z + Math.sign(c) * Math.abs(c) ** e * w * k); uv.push((x - X0) / (X1 - X0), j / around) } })
      for (let i = 0; i < ends.length - 1; i++) for (let j = 0; j < around; j++) { const a = i * w1 + j; ix.push(a, a + w1, a + 1, a + 1, a + w1, a + w1 + 1) }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
      const n = g.attributes.normal; for (let i = 0; i < ends.length; i++) { const a = i * w1, b = a + around, v = new T.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z) }
      add(mat, g)
    }
    const slab = (mat, outline, y, h, bev = .012) => { // a flat plate cut to an outline of [x, half width]
      const s = new T.Shape(); outline.forEach(([x, w], i) => i ? s.lineTo(x, w) : s.moveTo(x, w)); [...outline].reverse().forEach(([x, w]) => s.lineTo(x, -w))
      add(mat, new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 1 }).rotateX(Math.PI / 2).translate(0, y + h, 0))
    }
    const box = (mat, x, y, z, l, h, w, rz = 0) => add(mat, new T.BoxGeometry(l, h, w).rotateZ(rz).translate(x, y, z))
    const rod = (mat, a, b, r) => { const p = new T.Vector3(...a), d = new T.Vector3(...b).sub(p); add(mat, new T.CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize())).translate(p.x + d.x / 2, p.y + d.y / 2, p.z + d.z / 2)) }

    slab(black, [[-2.15, .5], [-1.6, .74], [.6, .8], [1.05, .45]], .07, .04)
    loft(noseArt, [[-.9, .3, .12, .52, 3, 0], [-.3, .37, .11, .6, 3.2, 0], [.35, .37, .11, .63, 3.2, 0], [.75, .31, .13, .62, 3, 0], [1.3, .235, .17, .55, 2.8, 0], [1.9, .165, .2, .43, 2.6, 0], [2.4, .115, .2, .32, 2.4, 0], [2.68, .07, .2, .27, 2.2, 0]])
    for (const o of [-1, 1]) {
      loft(podArt, [[-1.85, .07, .14, .3, 2.4, o * .22], [-1.25, .17, .13, .4, 2.6, o * .34], [-.6, .25, .12, .5, 3, o * .45], [.05, .27, .13, .57, 3.4, o * .5], [.5, .245, .24, .585, 3.6, o * .51]])
      box(black, .505, .42, o * .51, .02, .24, .4)
      rod(black, [.62, .62, o * .3], [.55, .74, o * .6], .012); box(black, .53, .77, o * .64, .06, .09, .17)
      // wishbones and pushrods
      for (const [x, y0, y1, dx] of [[1.68, .46, .44, .24], [1.68, .24, .27, .26]]) for (const k of [-1, 1]) rod(black, [x + dx * k, y0, o * .17], [x, y1, o * .7], .017)
      rod(black, [1.6, .5, o * .18], [1.7, .26, o * .68], .015)
      for (const [y0, y1] of [[.44, .46], [.22, .26]]) for (const k of [-1, 1]) rod(black, [-1.5 + .28 * k, y0, o * .14], [-1.58, y1, o * .62], .018)
      // wing endplates and floor edges
      slab2(2.3, .22, o * .96, .58, .27); slab2(-2.32, .74, o * .54, .56, .56)
      box(black, -.4, .13, o * .79, 1.7, .05, .02)
    }
    function slab2(x, y, z, l, h) { add(black, new T.BoxGeometry(l, h, .022).translate(x, y, z)) }
    loft(coverArt, [[-2.1, .045, .36, .5, 2.2, 0], [-1.5, .105, .32, .68, 2.2, 0], [-.95, .17, .36, .86, 2.3, 0], [-.5, .175, .46, .97, 2.4, 0], [-.27, .15, .6, 1, 2.6, 0]])
    box(black, -.262, .87, 0, .02, .16, .2)
    slab2(-1.55, .76, 0, .95, .2)
    // cockpit, driver, halo
    loft(black, [[-.24, .2, .6, .72, 3, 0], [0, .25, .58, .68, 3, 0], [.45, .22, .58, .65, 3, 0]], 3, 18)
    add(helmet, new T.SphereGeometry(.155, 22, 16).scale(1.1, 1, 1).translate(.06, .76, 0))
    add(visor, new T.SphereGeometry(.16, 18, 8, -.9 + Math.PI, 1.8, 1.25, .5).scale(1.1, 1, 1).translate(.066, .765, 0))
    add(black, new T.TubeGeometry(new T.CatmullRomCurve3([[-.32, .8, .27], [-.05, .89, .29], [.3, .91, .22], [.5, .9, .08], [.53, .895, 0], [.5, .9, -.08], [.3, .91, -.22], [-.05, .89, -.29], [-.32, .8, -.27]].map((p) => new T.Vector3(...p))), 36, .028, 8))
    rod(black, [.53, .9, 0], [.72, .6, 0], .024)
    // front wing: three elements sweeping up to the nose
    slab(black, [[2.16, .95], [2.36, .95], [2.76, .2]], .11, .02); slab(red, [[2.06, .94], [2.2, .94], [2.52, .22]], .18, .018); slab(black, [[1.98, .93], [2.08, .93], [2.3, .26]], .25, .016)
    // rear wing
    for (const [m, x, y, l, a] of [[black, -2.26, .98, .32, -.1], [red, -2.47, 1.07, .19, -.5], [black, -2.2, .5, .22, -.25]]) box(m, x, y, 0, l, .028, 1.08, a)
    box(black, -2.2, .72, 0, .09, .5, .03); box(black, -2.12, .19, 0, .34, .03, .9, .32)
    for (const [mat, p] of pile) { const q = new T.Mesh(joined(p), mat); q.castShadow = !ghost; q.receiveShadow = high && !ghost; shell.add(q) }

    const lamp = new T.Mesh(new T.BoxGeometry(.05, .14, .14), new T.MeshBasicMaterial({ color: 0x4a0008, transparent: ghost, opacity: ghost ? 0 : 1 })); lamp.position.set(-2.34, .36, 0); shell.add(lamp)
    if (!ghost) { // darkness gathered under the floor
      const under = new T.Mesh(new T.PlaneGeometry(6, 2.7).rotateX(-Math.PI / 2), layer({ map: glow, opacity: .75, polygonOffsetFactor: -3 })); under.position.y = .035; car.add(under)
    }
    // wheel face: tyre wall with its yellow band, then a dark rim
    const face = see || new T.MeshStandardMaterial({ shadowSide: T.DoubleSide, roughness: .6, metalness: .1, envMapIntensity: .7, map: canvasTex(256, 256, (g) => {
      g.fillStyle = '#17171a'; g.fillRect(0, 0, 256, 256); g.translate(128, 128)
      g.strokeStyle = '#e3b400'; g.lineWidth = 9; for (const a of [.35, 3.5]) { g.beginPath(); g.arc(0, 0, 105, a, a + 2.45); g.stroke() }
      g.fillStyle = '#33363b'; g.beginPath(); g.arc(0, 0, 80, 0, 6.3); g.fill(); g.strokeStyle = '#9a9ea4'; g.lineWidth = 4; g.stroke()
      for (let i = 0; i < 10; i++) { g.rotate(Math.PI / 5); g.fillStyle = '#0d0e10'; g.beginPath(); g.moveTo(9, 22); g.lineTo(18, 70); g.lineTo(-8, 70); g.lineTo(-3, 22); g.fill() }
      g.fillStyle = '#b9bcc1'; g.beginPath(); g.arc(0, 0, 13, 0, 6.3); g.fill()
    }) })
    const wheels = []
    for (const [x, z, w] of [[1.68, .8, .34], [1.68, -.8, .34], [-1.58, .78, .44], [-1.58, -.78, .44]]) {
      const hub = new T.Group(), spin = new T.Group(), e = w / 2; hub.position.set(x, .36, z); hub.add(spin); car.add(hub)
      const t = new T.Mesh(new T.LatheGeometry([[.3, -e], [.335, -e + .008], [.354, -e + .035], [.36, -e + .08], [.36, e - .08], [.354, e - .035], [.335, e - .008], [.3, e]].map((p) => new T.Vector2(...p)), 32).rotateX(Math.PI / 2), tyre); t.castShadow = !ghost; spin.add(t)
      for (const o of [-1, 1]) { const f = new T.Mesh(new T.CircleGeometry(.335, 32), face); f.position.z = o * (e - .002); f.castShadow = !ghost; if (o < 0) f.rotation.y = Math.PI; spin.add(f) }
      wheels.push({ hub, spin, front: x > 0 })
    }
    car.scale.setScalar(1.22)
    car.userData = { shell, wheels, lamp }
    scene.add(car)
    return car
  }
  const fine = ultra && (await import('./car-ultra.js')).makeCar
  const carMesh = fine ? fine({ T, canvasTex }) : buildCar(false), ghostMesh = fine ? fine({ T, canvasTex, ghost: true }) : buildCar(true)
  if (fine) {
    const under = new T.Mesh(new T.PlaneGeometry(6.2, 2.5).rotateX(-Math.PI / 2), layer({ map: glow, opacity: .75, polygonOffsetFactor: -3 })); under.position.y = .03; carMesh.add(under)
    scene.add(carMesh, ghostMesh)
  }

  if (!ultra) return { scene, camera, sun, carMesh, ghostMesh, canvasTex, overhead, near: near2, sunAt: SUN.clone().multiplyScalar(48).toArray(), maxScale: high ? 2 : 1.3 }

  // ==================== Ultra: shadows from everything, sparks, hot brakes ====================
  scene.traverse((m) => {
    if (!m.isMesh || carMesh.getObjectById(m.id) || ghostMesh.getObjectById(m.id)) return
    const solid = m.material.isMeshLambertMaterial || m.material.isMeshStandardMaterial || Array.isArray(m.material)
    if (solid) { m.receiveShadow = true; if (!m.geometry.index) m.castShadow = true }
  })
  const SP = 260, spPos = new Float32Array(SP * 6), spCol = new Float32Array(SP * 6), sparks = Array.from({ length: SP }, () => ({ life: 0 })), spGeo = new T.BufferGeometry()
  spGeo.setAttribute('position', new T.BufferAttribute(spPos, 3)); spGeo.setAttribute('color', new T.BufferAttribute(spCol, 3))
  const spMesh = new T.LineSegments(spGeo, new T.LineBasicMaterial({ vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false })); spMesh.frustumCulled = false; scene.add(spMesh)
  let spN = 0, heat = 0, burst = 0
  const discs = carMesh.userData.wheels.map((w) => { const m = new T.Mesh(new T.RingGeometry(.07, .15, 32), new T.MeshBasicMaterial({ color: 0, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.position.z = Math.sign(w.hub.position.z) * w.disc; w.hub.add(m); return m })
  const X = new T.Vector3(), Y = new T.Vector3(), mid3 = new T.Vector3()
  X.crossVectors(new T.Vector3(0, 1, 0), SUN).normalize(); Y.crossVectors(SUN, X).normalize()
  function update(car, x, y, z, h, dt) {
    const c = Math.cos(h), s = Math.sin(h), v = car.v
    wind.value += dt
    // keep the shadow map just ahead of the car, moving in whole texels so edges don't crawl
    mid3.set(x + c * 62, y, z + s * 62); const tx = REACH * 2 / 4096, a = mid3.dot(X), b = mid3.dot(Y)
    mid3.addScaledVector(X, Math.round(a / tx) * tx - a).addScaledVector(Y, Math.round(b / tx) * tx - b)
    sun.target.position.copy(mid3); sun.position.copy(mid3).addScaledVector(SUN, 320)
    // sparks when the floor touches down: in the dips, over kerbs, and now and then at full speed
    if (dt) {
      burst = Math.max(0, burst - dt)
      if (v > 58 && (car.heave > 9 || car.kerb && Math.random() < dt * 6 || v > 80 && Math.random() < dt * .7)) burst = Math.max(burst, .12 + Math.random() * .16)
      if (burst) for (let i = 0; i < 9; i++) { const o = (Math.random() - .5) * 1.1, q = sparks[spN++ % SP], k = v * (.35 + Math.random() * .4), side = (Math.random() - .5) * 9; Object.assign(q, { life: .25 + Math.random() * .5, x: x - c * 1.9 - s * o, y: y + .08, z: z - s * 1.9 + c * o, vx: c * k - s * side, vy: 1 + Math.random() * 5.5, vz: s * k + c * side }) }
      sparks.forEach((q, i) => {
        const o = i * 6
        if (q.life <= 0) { spCol.fill(0, o, o + 6); return }
        q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= 14 * dt; q.vx *= 1 - dt; q.vz *= 1 - dt
        const l = Math.max(0, Math.min(1, q.life * 3))
        spPos.set([q.x, q.y, q.z, q.x + (c * v - q.vx) * .012, q.y - q.vy * .012, q.z + (s * v - q.vz) * .012], o); spCol.set([16 * l, 7 * l, 1.8 * l, 5 * l, 1.2 * l, .1 * l], o)
      })
      spGeo.attributes.position.needsUpdate = spGeo.attributes.color.needsUpdate = true
      heat += ((car.brake > .3 && v > 15 ? 1 : 0) - heat) * Math.min(1, dt * (car.brake > .3 ? 2.6 : 1.1))
    }
    for (const d of discs) d.material.color.setRGB(7 * heat * heat, 1.5 * heat * heat, .15 * heat * heat)
    const lamp = carMesh.userData.lamp.material.color; if (car.brake > .1) lamp.multiplyScalar(9)
  }
  const { makeFx } = await import('./fx-ultra.js')
  const render = makeFx({ T, renderer, scene, SUN, HAZE })
  return { scene, camera, sun, carMesh, ghostMesh, canvasTex, overhead, near: walked, update, render, ultra, maxScale: 1.5 }
}
