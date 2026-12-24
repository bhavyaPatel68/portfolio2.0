// The forest and grass for Ultra High graphics. Loaded by world-real.js.
// 24 different plants are painted once, then every tree gets its own size, shape, lean, mirror and colour, so no two look alike.
export function makeFlora({ T, renderer, SUN, wind }) {
  let seed = 90210
  const rnd = () => { // mulberry32: simpler ones leave visible rows in the grass
    seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const from = (a, b) => a + rnd() * (b - a), clamp = (x, a, b) => Math.min(b, Math.max(a, x))
  // smooth random patches over the land, so species and colours grow in groups
  const hash = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
  const patch = (x, z, size, k) => {
    x /= size; z /= size; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    return (hash(i, j, k) * (1 - a) + hash(i + 1, j, k) * a) * (1 - b) + (hash(i, j + 1, k) * (1 - a) + hash(i + 1, j + 1, k) * a) * b
  }

  // ---------- painting ----------
  const sheet = (cols, rows, cw, ch, list) => {
    const c = document.createElement('canvas'); c.width = cols * cw; c.height = rows * ch
    const g = c.getContext('2d')
    list.forEach((draw, i) => {
      g.save(); g.translate((i % cols) * cw, Math.floor(i / cols) * ch); g.beginPath(); g.rect(5, 5, cw - 10, ch - 5); g.clip(); draw(g); g.restore()
    })
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.wrapS = t.wrapT = T.ClampToEdgeWrapping
    t.userData = { cols, rows, cw, ch }
    return t
  }
  const H = 1024
  // spruce and fir: tiers of drooping branches, each one its own length, with gaps and stray tips
  const conifer = (w, h, { hue, light, thick = 1, droop = .3, taper = .85, ragged = .3, skirt = 0, sat = 24 }) => ({ w, h, draw(g) {
    const W = H * w / h, mid = W / 2, half = W / 2 - 12, bend = from(-14, 14), axis = (u) => mid + bend * Math.sin(u * 2.6)
    g.scale(512 / W, 1); g.lineCap = 'round'
    g.strokeStyle = '#2b2119'; g.lineWidth = 13; g.beginPath(); g.moveTo(mid, H); g.lineTo(axis(.3), H * .7); g.stroke()
    const reach = (u) => ((1 - u) ** taper) * half * (u < .08 ? .8 + u * 2.5 : 1) + 4, foot = H * (1 - skirt) - 26, tall = foot - 26
    const lop = [from(.78, 1), from(.78, 1)] // one side is always a little thinner
    g.fillStyle = `hsl(${hue + 8},${sat}%,${light * .26}%)` // the dark inside
    g.beginPath(); g.moveTo(axis(1), 34)
    for (const sd of [1, -1]) for (let k = 0; k <= 30; k++) { const u = sd > 0 ? 1 - k / 30 : k / 30; g.lineTo(axis(u) + sd * reach(u) * (.5 + rnd() * .2) * lop[sd > 0 ? 0 : 1], foot - u * tall) }
    g.fill()
    const tones = [.36, .55, .78, 1.02, 1.3]
    for (let u = 0; u < .985; u += .0105 + rnd() * .009) {
      const y0 = foot - u * tall, r = reach(u), n = Math.round((7 + r * .05) * thick)
      for (let b = 0; b < n; b++) {
        const d = clamp((b + rnd()) / n * 2 - 1, -1, 1), side = d < 0 ? 1 : 0
        const len = r * d * lop[side] * (1 - ragged * rnd() + (rnd() < .06 ? .16 : 0)), sag = droop * Math.abs(len) + (1 - Math.abs(d)) * 16, x0 = axis(u), y1 = y0 + from(-9, 9)
        const steps = Math.ceil(5 + Math.abs(len) * .2)
        for (let t = 0; t < 3; t++) { // three passes, from the shaded underside to the lit top
          g.strokeStyle = `hsl(${hue + from(-7, 9)},${sat + from(-5, 6)}%,${light * tones[clamp(t + Math.floor(rnd() * 2) + (Math.abs(d) > .6 ? 1 : 0), 0, 4)]}%)`; g.lineWidth = from(1.1, 2.7); g.beginPath()
          for (let i = 0; i < steps; i++) {
            const q = .12 + .88 * (i + rnd()) / steps, x = x0 + len * q, y = y1 + sag * q * q - (2 - t) * -4, l = from(5, 19) * (1 - u * .5)
            g.moveTo(x, y); g.lineTo(x + Math.sign(len || 1) * from(0, 9), y + l)
          }
          g.stroke()
        }
      }
    }
  } })
  // broad trees, pines and bushes: a crown of many leafy boughs, back ones dark and front ones lit from above
  const leafy = (w, h, { hue, sat = 30, light = 20, base = .3, boughs = 44, leaf = 4.6, shape = 1, open = 0, trunk = '#3d352b', stem = 18, needles = false, spread = 24 }) => ({ w, h, draw(g) {
    const W = H * w / h, mid = W / 2, top = 26, foot = H * (1 - base), cy = (top + foot) / 2, ry = (foot - top) / 2, rx = W / 2 - 14, lean = from(-.08, .08)
    g.scale(512 / W, 1); g.lineCap = 'round'; g.strokeStyle = trunk
    if (base > 0) {
      const f = [mid + lean * W, foot - ry * .55]
      g.lineWidth = stem; g.beginPath(); g.moveTo(mid, H); g.quadraticCurveTo(mid + from(-14, 14), (H + f[1]) / 2, ...f); g.stroke()
      for (let k = 0; k < 9; k++) { g.lineWidth = stem * from(.18, .42); const y = H - (H - f[1]) * from(.55, 1); g.beginPath(); g.moveTo(mid + lean * W * .6, y); g.quadraticCurveTo(mid + from(-.2, .2) * W, y - 60, mid + from(-.8, .8) * rx, y - from(60, ry)); g.stroke() }
    }
    const blobs = []
    for (let k = 0; k < boughs; k++) { // boughs sit evenly but never regularly round the crown
      const a = k * 2.39996 + rnd() * .9, q = Math.sqrt((k + .5) / boughs), size = from(.2, .36) * Math.min(rx, ry) * (1.12 - q * .35)
      const y = cy + Math.sin(a) * q * (ry - size * .75), v = clamp((y - top) / (2 * ry), 0, 1), wide = Math.sin(Math.PI * clamp(.1 + v * .84, 0, 1) ** shape) ** .55
      blobs.push({ x: mid + lean * W * (1 - v) + Math.cos(a) * q * (rx - size * .95) * wide * 1.05, y, size, z: rnd() })
    }
    blobs.sort((a, b) => a.z - b.z)
    const leaves = (b, n, grow, tone) => {
      for (let t = 0; t < 6; t++) {
        g.fillStyle = g.strokeStyle = `hsl(${hue + from(-spread, spread) * .5},${sat + from(-6, 6)}%,${light * tone(t / 5) * from(.86, 1.14)}%)`; g.lineWidth = 1.3; g.beginPath()
        for (let i = 0; i < n / 6; i++) {
          const a = rnd() * 6.283, q = rnd() ** .58 * grow, wob = 1 + .22 * Math.sin(a * 5 + b.x), x = b.x + Math.cos(a) * q * b.size * 1.16 * wob
          const y = b.y + (Math.sin(a) * .5 + (.5 - t / 5) * .95) * q * b.size * .92 * wob, s = leaf * from(.55, 1.35), r = rnd() * 3.14, c = Math.cos(r) * s, d = Math.sin(r) * s
          if (needles) { g.moveTo(x - c, y - Math.abs(d)); g.lineTo(x + c * 1.6, y + Math.abs(d) * .6) } else { g.moveTo(x - c, y - d); g.lineTo(x + d * .5, y - c * .5); g.lineTo(x + c, y + d); g.lineTo(x - d * .5, y + c * .5); g.closePath() }
        }
        needles ? g.stroke() : g.fill()
      }
    }
    for (const b of blobs) if (rnd() > open) leaves(b, 420, .95, () => .3)
    blobs.forEach((b, i) => leaves(b, 520, 1, (t) => (.32 + t * .95) * (.62 + .42 * i / blobs.length) * (.74 + .36 * clamp((foot - b.y) / (2 * ry), 0, 1))))
  } })
  const dead = (w, h) => ({ w, h, draw(g) { // a bare trunk, as in any real forest
    g.scale(512 / (H * w / h), 1); const m = H * w / h / 2; g.lineCap = 'round'; g.strokeStyle = '#5b5248'; g.lineWidth = 11; g.beginPath(); g.moveTo(m, H); g.lineTo(m + 8, 60); g.stroke()
    for (let k = 0; k < 74; k++) { const y = 90 + rnd() * 700, l = (y - 40) * .2 * from(.3, 1) * (rnd() < .5 ? -1 : 1); g.strokeStyle = rnd() < .5 ? '#5f574d' : '#463f37'; g.lineWidth = from(1.5, 4); g.beginPath(); g.moveTo(m + 4, y); g.quadraticCurveTo(m + l * .6, y + 6, m + l, y + from(8, 46)); g.stroke() }
  } })
  const PLANTS = [
    conifer(8.2, 18, { hue: 112, light: 25, thick: 1.15 }), conifer(6.4, 19, { hue: 122, light: 23, droop: .42, taper: .95 }), conifer(9.6, 17, { hue: 100, light: 27, ragged: .42 }), conifer(7.4, 16, { hue: 130, light: 25, droop: .2, sat: 19 }),
    conifer(5.4, 17, { hue: 106, light: 26, taper: 1.05, ragged: .24 }), conifer(8.8, 20, { hue: 116, light: 22, droop: .5, ragged: .46, skirt: .07 }), conifer(7.8, 15, { hue: 92, light: 30, thick: 1.25, taper: .75 }), conifer(6.8, 18, { hue: 126, light: 27, ragged: .5, thick: .8, skirt: .12 }),
    leafy(13, 16, { hue: 86, light: 24, base: .2 }), leafy(14.5, 15, { hue: 78, light: 26, base: .17, boughs: 52, shape: .85 }), leafy(10.5, 18, { hue: 92, light: 22, base: .22, shape: 1.25 }), leafy(12, 17, { hue: 70, light: 27, base: .24, open: .15, boughs: 38 }),
    leafy(15, 17, { hue: 96, light: 21, base: .15, boughs: 58 }), leafy(8.5, 17, { hue: 74, light: 31, sat: 34, base: .3, boughs: 34, leaf: 3.6, open: .3, trunk: '#b9b4a6', stem: 11 }), leafy(12, 15, { hue: 50, light: 30, sat: 42, base: .2, spread: 18 }), leafy(9.5, 19, { hue: 82, light: 25, base: .18, shape: 1.5, boughs: 48 }),
    leafy(9, 19, { hue: 108, light: 24, sat: 20, base: .52, boughs: 24, needles: true, leaf: 7, trunk: '#80563c', stem: 15 }), leafy(8, 20, { hue: 114, light: 22, sat: 19, base: .44, boughs: 28, needles: true, leaf: 7, trunk: '#74503a', stem: 13 }), dead(5, 15), conifer(3.4, 6, { hue: 98, light: 32, thick: 1.4, ragged: .2 }),
    leafy(5.6, 3, { hue: 84, light: 23, base: 0, boughs: 34, leaf: 11, shape: .55 }), leafy(4.2, 3.2, { hue: 72, light: 27, base: 0, boughs: 26, leaf: 11, shape: .6 }), leafy(6.4, 2.4, { hue: 94, light: 21, base: 0, boughs: 38, leaf: 10, shape: .5 }), leafy(4.6, 3.8, { hue: 62, light: 27, sat: 34, base: 0, boughs: 26, leaf: 11, shape: .7 })
  ]

  // ---------- drawing them ----------
  const cells = (list, sh) => { const a = new Float32Array(list.length * 4); list.forEach(([n, lean], i) => a.set([n % sh.cols / sh.cols, 1 - (Math.floor(n / sh.cols) + 1) / sh.rows, rnd() < .5 ? 1 : 0, lean], i * 4)); return new T.InstancedBufferAttribute(a, 4) }
  const UV = (sh) => `#include <uv_vertex>
    vMapUv = cell.xy + vec2(mix(uv.x, 1.0 - uv.x, cell.z), uv.y * .97) / vec2(${sh.cols}.0, ${sh.rows}.0);`
  const FACE = (sun, sway) => `
    vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
    vec3 upV = normalize(viewMatrix[1].xyz), sideV = normalize(cross(upV, ${sun ? 'vec3(0.0, 0.0, 1.0)' : '-mvPosition.xyz'}));
    float high = uv.y * length(instanceMatrix[1].xyz), own = fract(instanceMatrix[3].x * .37 + instanceMatrix[3].z * .53) * 6.28;
    float gust = (.55 + .45 * sin(wind * .35 + instanceMatrix[3].x * .012 + instanceMatrix[3].z * .015)) * (.6 + .7 * sin(wind * (.8 + own * .06) + own) + .2 * sin(wind * 2.1 + own * 3.0)); // a light breeze: each tree leans a little and rocks in its own time
    mvPosition.xyz += sideV * (position.x * length(instanceMatrix[0].xyz) + high * cell.w + uv.y * high * gust * ${sway}) + upV * high;
    gl_Position = projectionMatrix * mvPosition;`
  // far away, small pictures lose their thin parts and pick up dark edges. This puts both right.
  const TRIM = (sh) => `#include <map_fragment>
    { vec2 tx = vMapUv * vec2(${sh.cols * sh.cw}.0, ${sh.rows * sh.ch}.0); float lod = clamp(.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))), 0.0, 5.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb / max(diffuseColor.a, .3), min(lod, 1.0)); diffuseColor.a *= 1.0 + lod * .28; if (diffuseColor.a < .42) discard; }`

  // spots: where trees may stand. bush(x, z): whether there's room for undergrowth. Returns the mesh and its trees, for the overhead camera.
  function forest(spots, height, free) {
    const sh = sheet(8, 3, 512, H, PLANTS.map((p) => p.draw)), all = [], kinds = [], solid = [], m4 = new T.Matrix4(), col = new T.Color()
    const add = (n, x, z, k, kx, tint, lean) => { all.push([x, height(x, z) - .35, z, PLANTS[n].w * k * kx, PLANTS[n].h * k, tint]); kinds.push([n, lean]) }
    for (const p of spots) {
      const mix = patch(p.x, p.z, 120, 1) + (rnd() - .5) * .5, old = patch(p.x, p.z, 70, 2), warm = patch(p.x, p.z, 150, 3), r = rnd()
      const n = r < .012 ? 18 : r < .1 ? 19 : mix < .56 ? Math.floor(rnd() * 8) : mix < .64 ? 16 + Math.floor(rnd() * 2) : 8 + Math.floor(rnd() * 8)
      const k = n === 19 ? from(.5, 1.5) : (.62 + old * .4) * (.72 + rnd() * .62 + (rnd() < .07 ? .3 : 0)), kx = from(.82, 1.3), shade = from(.72, 1.2)
      add(n, p.x, p.z, k, kx, [shade * (.92 + warm * .2 + rnd() * .1), shade, shade * (.82 + rnd() * .24)], (rnd() - .5) * .07)
      solid.push([p, k * kx, k, shade])
      for (let q = rnd() < .75 ? 1 + Math.floor(rnd() * 2) : 0; q > 0; q--) { // bushes fill the gaps between trunks
        const a = rnd() * 6.283, d = from(2.5, 6.5), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, s = from(.6, 1.35), b = from(.7, 1.15)
        if (free(x, z)) add(20 + Math.floor(rnd() * 4), x, z, s, from(.8, 1.4), [b * (.9 + warm * .25), b, b * .9], 0)
      }
    }
    const g = new T.PlaneGeometry(1, 1).translate(0, .5, 0); g.setAttribute('cell', cells(kinds, sh.userData))
    const mat = new T.MeshBasicMaterial({ map: sh, alphaTest: .42 }), depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: sh, alphaTest: .42 }), u = sh.userData
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { wind, sunDir: { value: SUN } })
      s.vertexShader = 'attribute vec4 cell; uniform float wind; uniform vec3 sunDir; varying vec4 vSun;\n' + s.vertexShader.replace('#include <uv_vertex>', UV(u)).replace('#include <project_vertex>', FACE(false, '.011') + `
        vec3 sv = normalize((viewMatrix * vec4(sunDir, 0.0)).xyz); vSun = vec4(dot(sideV, sv), dot(normalize(mvPosition.xyz), sv), uv.x * 2.0 - 1.0, uv.y);`)
      s.fragmentShader = 'varying vec4 vSun;\n' + s.fragmentShader.replace('#include <map_fragment>', TRIM(u) + `
        float side = clamp(.5 - .5 * vSun.y + .75 * vSun.x * vSun.z, 0.0, 1.0), through = pow(max(vSun.y, 0.0), 3.0) * (.35 + .65 * abs(vSun.z)), tip = .3 + .7 * vSun.w;
        diffuseColor.rgb *= vec3(.6, .74, 1.0) * (.34 + .4 * vSun.w) + vec3(3.3, 2.1, 1.0) * side * tip + vec3(2.6, 1.8, .4) * through;`)
    }
    depth.onBeforeCompile = (s) => {
      s.uniforms.wind = wind; s.vertexShader = 'attribute vec4 cell; uniform float wind;\n' + s.vertexShader.replace('#include <uv_vertex>', UV(u)).replace('#include <project_vertex>', FACE(true, '.011'))
    }
    mat.customProgramCacheKey = () => 'flora'; depth.customProgramCacheKey = () => 'floraShade'
    const mesh = new T.InstancedMesh(g, mat, all.length); mesh.castShadow = true; mesh.customDepthMaterial = depth; mesh.frustumCulled = false
    all.forEach(([x, y, z, w, h, c], i) => { m4.makeScale(w, h, w).setPosition(x, y, z); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setRGB(...c)) })
    return { mesh, solid }
  }

  // ---------- grass: only the stretch around the car exists, and it is replanted as you drive ----------
  const tuft = ({ n, tall, wide, hue, sat = 28, light = 30, heads = null, flowers = null }) => (g) => {
    g.lineCap = 'round'
    for (let i = 0; i < n; i++) {
      const x = 22 + rnd() * 212, mid = 1 - Math.abs(x - 128) / 150, y = 128 - Math.max(12, 118 * tall * from(.45, 1) * (.55 + .45 * mid)), l = (rnd() - .5) * wide + (x - 128) * .16, w = from(1.1, 2.3), L = light * from(.75, 1.25), h = hue + from(-13, 13)
      const f = g.createLinearGradient(0, 128, 0, y); f.addColorStop(0, `hsl(${h},${sat}%,${L * .8}%)`); f.addColorStop(1, `hsl(${h - 6},${sat + 5}%,${L * 1.25}%)`)
      g.fillStyle = f; g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x - w * .6, (128 + y) / 2, x + l, y); g.quadraticCurveTo(x + w * .9, (128 + y) / 2, x + w, 128); g.fill()
      if (heads && rnd() < .3) { g.strokeStyle = heads; g.lineWidth = 3; g.beginPath(); g.moveTo(x + l, y); g.lineTo(x + l * .85, y + 15); g.stroke() }
      if (flowers && rnd() < .14) { g.fillStyle = flowers; g.beginPath(); g.arc(x + l, y + 3, from(2.6, 4.4), 0, 6.3); g.fill() }
    }
  }
  const leaves = (hue, light) => (g) => { for (let i = 0; i < 90; i++) { const x = from(24, 232), y = 128 - rnd() * 62 * (1 - Math.abs(x - 128) / 150); g.fillStyle = `hsl(${hue + from(-10, 10)},30%,${light * from(.6, 1.25)}%)`; g.beginPath(); g.ellipse(x, y, from(4, 10), from(2.5, 5), from(-.6, .6), 0, 6.3); g.fill() } }
  const TUFTS = [
    tuft({ n: 130, tall: .55, wide: 40, hue: 82 }), tuft({ n: 150, tall: .7, wide: 54, hue: 88, light: 28 }), tuft({ n: 110, tall: .62, wide: 70, hue: 74, light: 32 }), tuft({ n: 140, tall: .48, wide: 34, hue: 92, light: 27 }),
    tuft({ n: 95, tall: 1, wide: 62, hue: 72, light: 32, heads: '#a89b6a' }), tuft({ n: 85, tall: .95, wide: 84, hue: 66, sat: 28, light: 35, heads: '#b5a26c' }), leaves(92, 27), tuft({ n: 100, tall: .7, wide: 50, hue: 84, flowers: '#e9e6d6' })
  ]
  // plant(chunk, list): fills list with [x, y, z, metres from the wall] for one chunk
  function meadow(scene, plant, each, count) {
    const sh = sheet(4, 2, 256, 128, TUFTS), u = sh.userData, m4 = new T.Matrix4(), col = new T.Color()
    const mat = new T.MeshLambertMaterial({ map: sh, alphaTest: .4 })
    mat.onBeforeCompile = (s) => { // lit and shaded like the ground under it
      s.uniforms.wind = wind
      s.vertexShader = 'attribute vec4 cell; uniform float wind;\n' + s.vertexShader.replace('#include <uv_vertex>', UV(u)).replace('#include <project_vertex>', FACE(false, '.05').replace('float high = uv.y *', 'sideV = normalize(sideV + normalize(mvPosition.xyz) * cell.w * 2.6); float high = uv.y * smoothstep(175.0, 120.0, -mvPosition.z) *'))
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', TRIM(u))
    }
    mat.customProgramCacheKey = () => 'meadow'
    const pool = Array.from({ length: count }, () => {
      const g = new T.PlaneGeometry(1, 1).translate(0, .5, 0); g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(each * 4), 4))
      const m = new T.InstancedMesh(g, mat, each); m.setColorAt(0, col); m.frustumCulled = false; m.receiveShadow = true; m.userData.c = -1; scene.add(m); return m
    })
    const fill = (m, c) => {
      m.userData.c = c; seed = c * 7919 + 13; let i = 0; const cell = m.geometry.attributes.cell
      plant(c, each, rnd, (x, y, z, wall) => {
        const rough = patch(x, z, 9, 5), kind = patch(x, z, 5, 6), dry = patch(x, z, 26, 7), long = wall < 2.2 || rnd() < (rough - .55) * .9
        const n = long ? (kind > .3 ? 4 : 5) : rnd() < (kind - .6) * 1.2 ? 6 : kind < .2 && rnd() < .3 ? 7 : Math.floor(rnd() * 4)
        const s = from(.7, 1.25), h = (long ? from(.34, .62) : from(.15, .34) * (.7 + rough * .8)) * s, v = from(.7, 1.05)
        m4.makeScale((long ? .7 : .58) * s, h, 1).setPosition(x, y, z); m.setMatrixAt(i, m4); m.setColorAt(i, col.setRGB(v * (.52 + dry * .24), v * .92, v * (.72 - dry * .1)))
        cell.setXYZW(i, n % 4 / 4, 1 - (Math.floor(n / 4) + 1) / 2, rnd() < .5 ? 1 : 0, (rnd() - .5) * .5); i++
      })
      m.count = i; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = cell.needsUpdate = true
    }
    return (want, on) => { // want: the chunks near the car. At most one is replanted per frame, unless we jumped somewhere new.
      const missing = want.filter((c) => !pool.some((m) => m.userData.c === c)), spare = pool.filter((m) => !want.includes(m.userData.c))
      for (const c of missing.length > 2 ? missing : missing.slice(0, 1)) fill(spare.pop(), c)
      for (const m of pool) m.visible = on && want.includes(m.userData.c)
    }
  }
  return { forest, meadow }
}
