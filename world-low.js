// Low graphics: simple shapes and flat colours. Loaded by game.js.
export async function build({ T, renderer, Spa, touch, high }) {
  const { track, line, N, WIDTH, KERB, WALL, wrap } = Spa
  const LAP = Spa.length
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b)

  // ==================== scene ====================
  const SKY = 0xb9cfdb
  const scene = new T.Scene()
  scene.background = new T.Color(SKY)
  scene.fog = new T.Fog(SKY, 260, 950)
  const camera = new T.PerspectiveCamera(56, 1, 1, 1000) // the haze hides everything past 950 m
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  scene.add(new T.HemisphereLight(0xeaf4ff, 0x5d7048, 1.9))
  const sun = new T.DirectionalLight(0xfff3da, 2.7)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 10, far: 160 })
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
  const speckle = (base, dots, n, size) => (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h)
    for (let i = 0; i < n; i++) { g.fillStyle = dots[Math.floor(rnd() * dots.length)]; const r = size * (.4 + rnd()); g.fillRect(rnd() * w, rnd() * h, r, r) }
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
  function strip(i0, i1, a, b, y, mat, vScale = 12) {
    const h = (o, i, c) => typeof y === 'function' ? y(o, i) : c.y + y
    const pos = [], uv = [], ix = [], f = (o, i) => typeof o === 'function' ? o(i) : o
    for (let i = i0, n = 0; i <= i1; i++, n++) {
      const c = track[i % N], sx = -Math.sin(c.h), sz = Math.cos(c.h), l = f(a, i % N), r = f(b, i % N)
      pos.push(c.x + sx * l, h(l, i % N, c), c.z + sz * l, c.x + sx * r, h(r, i % N, c), c.z + sz * r)
      uv.push(l / vScale, i * track.gap / vScale, r / vScale, i * track.gap / vScale)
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
    for (const [q, hex] of list) { c.set(hex); for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k].x, q[k].y, q[k].z); col.push(c.r, c.g, c.b) } }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
    const m = new T.Mesh(g, mat || lam(0xffffff, { vertexColors: true, side: T.DoubleSide })); m.receiveShadow = true; scene.add(m)
    return m
  }

  // ---------- ground ----------
  const grassTex = canvasTex(256, 256, speckle('#6b9549', ['#719b4f', '#648d43', '#6e994c', '#608941'], 6000, 3.2))
  const turf = lam(0xffffff, { map: grassTex })
  {
    const X0 = -1500, Z0 = -1900, STEP = 20, nx = 160, nz = 190, pos = [], uv = [], ix = []
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = X0 + i * STEP, z = Z0 + j * STEP, [y, d] = land(x, z)
      pos.push(x, y - 3.2 * clamp((66 - d) / 22, 0, 1), z); uv.push(x / 15, z / 15) // tucked under the verges
      if (i < nx && j < nz) { const k = j * (nx + 1) + i; ix.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2) }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
    scene.add(new T.Mesh(g, turf))
  }
  // verges: level with the road as far as the barrier, then down to meet the land
  room.forEach((lim, k) => {
    const sd = k ? 1 : -1, flat = lim.map((m) => Math.min(m, FLAT)), meet = track.map((c, i) => land(c.x - Math.sin(c.h) * lim[i] * sd, c.z + Math.cos(c.h) * lim[i] * sd)[0] - (lim[i] === EDGE ? .9 : .1))
    const pair = (a, b) => k ? [a, b] : [b, a]
    const inner = (i) => sd * Math.min(flat[i], lim[i] < FLAT ? WIDTH / 2 + 1 : FLAT), outer = (i) => sd * lim[i]
    const high = (o, i) => Math.abs(o) > Math.abs(inner(i)) + .01 ? meet[i] : track[i].y - .07
    strip(0, N, ...pair(sd * (WIDTH / 2 - .5), inner), high, turf, 15)
    strip(0, N, ...pair(inner, outer), high, turf, 15)
  })

  const bend = track.map((_, i) => { let k = 0; for (let o = -6; o <= 6; o++) k += track[(i + o + N) % N].k; return k / 13 })
  const near = (i, r, f) => { let m = 0; for (let o = -r; o <= r; o++) m = Math.max(m, f(bend[(i + o + N) % N])); return m }
  // tarmac run-off grows on the outside of every bend
  const grow = (sg) => { const raw = bend.map((_, i) => near(i, 12, (k) => clamp((k * sg - .003) / .006, 0, 1))); return raw.map((_, i) => { let s = 0; for (let o = -10; o <= 10; o++) s += raw[(i + o + N) % N]; return Math.max(0, Math.min(s / 21 * 13, room[sg > 0 ? 0 : 1][i] - WIDTH / 2 - KERB - 1)) }) }
  const runL = grow(1), runR = grow(-1)
  const tarmac = lam(0xffffff, { map: canvasTex(256, 256, speckle('#8b8d92', ['#85878c', '#929499', '#7f8186'], 1800, 4)) })
  strip(0, N, (i) => -WIDTH / 2 - KERB - runL[i], -WIDTH / 2, -.03, tarmac)
  strip(0, N, WIDTH / 2, (i) => WIDTH / 2 + KERB + runR[i], -.03, tarmac)
  const stripe = (from, col) => { // painted run-off lines, like the ones on the portfolio
    const m = lam(col, { side: T.DoubleSide })
    strip(0, N, (i) => -WIDTH / 2 - KERB - Math.min(runL[i], from + 1.1), (i) => -WIDTH / 2 - KERB - Math.min(runL[i], from), -.015, m)
    strip(0, N, (i) => WIDTH / 2 + KERB + Math.min(runR[i], from), (i) => WIDTH / 2 + KERB + Math.min(runR[i], from + 1.1), -.015, m)
  }
  stripe(3.5, 0xd5001c); stripe(6, 0xffd800); stripe(8.5, 0xd5001c)

  const asphalt = canvasTex(256, 256, (g, w, h) => {
    speckle('#46484e', ['#4e5056', '#3f4147', '#55575d', '#3b3d42'], 5200, 2.6)(g, w, h)
    g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, w, 3)
  })
  strip(0, N, -WIDTH / 2, WIDTH / 2, 0, lam(0xffffff, { map: asphalt }))
  // dark rubber where everybody drives
  const mid = line.map((p, i) => { const c = track[i]; return -Math.sin(c.h) * (p.x - c.x) + Math.cos(c.h) * (p.z - c.z) })
  const rubber = new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .13, depthWrite: false })
  strip(0, N, (i) => mid[i] - 2.2, (i) => mid[i] + 2.2, .012, rubber)
  strip(0, N, (i) => mid[i] - 1.2, (i) => mid[i] + 1.2, .014, rubber)
  const white = lam(0xf4f4f4)
  strip(0, N, -WIDTH / 2, -WIDTH / 2 + .28, .02, white); strip(0, N, WIDTH / 2 - .28, WIDTH / 2, .02, white)

  // kerbs
  const kerbs = []
  for (let i = 0; i < N; i++) if (near(i, 5, Math.abs) > .0045) for (const sd of [-1, 1]) {
    const a = i * track.gap, half = track.gap / 2
    const e = place
    for (const n of [0, 1]) { const s = a + n * half; kerbs.push([[e(s, sd * WIDTH / 2, .02), e(s + half, sd * WIDTH / 2, .02), e(s + half, sd * (WIDTH / 2 + KERB), .1), e(s, sd * (WIDTH / 2 + KERB), .1)], n ? 0xffffff : 0xd5001c]) }
  }
  quads(kerbs)

  // start line and grid
  const paint = [], sq = WIDTH / 14, at = (s, o) => place(s, o, .025)
  const slab = (s0, s1, o0, o1, col = 0xf4f4f4) => paint.push([[at(s0, o0), at(s1, o0), at(s1, o1), at(s0, o1)], col])
  for (let r = 0; r < 3; r++) for (let i = 0; i < 14; i++) slab(r * sq, (r + 1) * sq, -WIDTH / 2 + i * sq, -WIDTH / 2 + (i + 1) * sq, (r + i) % 2 ? 0xffffff : 0x15151a)
  for (let i = 0; i < 20; i++) { const s = -8 - i * 8, o = i % 2 ? 3.4 : -3.4; slab(s, s + .25, o - 1.4, o + 1.4); slab(s - 2, s, o - 1.4, o - 1.2); slab(s - 2, s, o + 1.2, o + 1.4) }
  quads(paint)

  // ---------- barriers, trees, buildings ----------
  const clear = (x, z, r) => { for (let i = 0; i < N; i += 4) if ((track[i].x - x) ** 2 + (track[i].z - z) ** 2 < r * r) return false; return true }
  const wall = []
  for (const sd of [-1, 1]) for (let i = 0; i < N; i += 2) {
    const o = sd * (WALL + 1.6), a = spot(i * track.gap, o, -.4), b = spot((i + 2) * track.gap, o, -.4)
    if (!clear(a.x, a.z, 21) || !clear(b.x, b.z, 21)) continue // no room, such as inside a hairpin or beside another part of the lap
    const col = (i / 2) % 12 < 2 ? 0xd5001c : (i / 2) % 12 < 4 ? 0xffffff : 0xaab0b7
    wall.push([[a, b, b.clone().setY(b.y + 1.25), a.clone().setY(a.y + 1.25)], col])
  }
  quads(wall)

  const tree = (() => {
    const parts = [new T.ConeGeometry(3.1, 7, 7).translate(0, 5.2, 0), new T.ConeGeometry(2.3, 6, 7).translate(0, 9, 0)]
    const pos = parts.flatMap((p) => [...p.toNonIndexed().attributes.position.array])
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
    return g
  })()
  const STANDS = [[30, -31, 150], [300, -32, 60], [870, 33, 80], [1060, -34, 70], [2220, -33, 60], [3760, 34, 90], [4950, -33, 60], [6480, -33, 60], [-20, 36, 190]]
  const seats = STANDS.flatMap(([s, o, len]) => Array.from({ length: 9 }, (_, i) => spot(s + (i / 8 - .5) * (len + 30), o * 1.1)))
  const spots = [], many = touch ? 2600 : 4600
  for (let tries = 0; spots.length < many && tries < many * 5; tries++) {
    const s = rnd() * LAP, p = spot(s, (rnd() < .5 ? -1 : 1) * (34 + rnd() ** 1.6 * 130))
    if (clear(p.x, p.z, 33) && seats.every((q) => q.distanceToSquared(p) > 700)) spots.push(p)
  }
  const bark = lam(0xffffff, { flatShading: true }), groves = new Map() // trees are kept in 300 m squares, so ones you can't see are skipped
  const m4 = new T.Matrix4(), col = new T.Color()
  spots.forEach((p, i) => {
    const k = .8 + rnd() * .9
    m4.makeRotationY(rnd() * 6).scale(new T.Vector3(k, k * (.85 + rnd() * .4), k)).setPosition(p.x, land(p.x, p.z)[0] - 1.2, p.z)
    const key = `${Math.floor(p.x / 300)},${Math.floor(p.z / 300)}`
    if (!groves.has(key)) groves.set(key, [])
    groves.get(key).push([m4.clone(), col.setHSL(.29 + rnd() * .07, .34 + rnd() * .12, .2 + rnd() * .1).clone()])
  })
  for (const list of groves.values()) {
    const m = new T.InstancedMesh(tree, bark, list.length)
    list.forEach(([a, c], i) => { m.setMatrixAt(i, a); m.setColorAt(i, c) })
    m.computeBoundingSphere(); scene.add(m)
  }

  const sign = (text, bg, fg, w = 512, h = 128, size = 84) => new T.MeshBasicMaterial({ map: canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.font = `italic 900 ${size}px Archivo, "Arial Black", Arial, sans-serif`; g.fillText(text, w / 2, h / 2 + 4, w * .92)
  }) })
  await Promise.race([document.fonts.load('italic 900 80px Archivo'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {})
  function block(s, off, len, h, deep, mats, lift = 0) {
    const n = Math.max(1, Math.round(len / 16)), piece = len / n, sink = lift ? 0 : 5 // pieces step up the hill, with footings below ground
    for (let i = 0; i < n; i++) {
      const at = s + (i + .5) * piece - len / 2, p = spot(at, off)
      if (!clear(p.x, p.z, WALL)) continue
      const m = new T.Mesh(new T.BoxGeometry(piece + .2, h + sink, deep), mats); m.position.set(p.x, p.y + lift + (h - sink) / 2, p.z); m.rotation.y = -heading(at); scene.add(m)
    }
  }
  const plain = lam(0x4a4d57), fans = lam(0xffffff, { map: canvasTex(256, 64, speckle('#5c606b', ['#d5001c', '#ffffff', '#ffe100', '#22252c', '#d5001c', '#9aa3b2'], 1500, 5)) })
  const crowd = [plain, plain, fans, plain, fans, fans]
  function stand(s, off, len) {
    for (let k = 0; k < 5; k++) block(s, off + Math.sign(off) * k * 3, len, 2 + k * 1.7, 3, crowd)
    block(s, off + Math.sign(off) * 9, len, .5, 14, lam(0xf1f1f1), 14)
  }
  STANDS.slice(0, -1).forEach((s) => stand(...s))
  const pit = lam(0xe9ebee), glass = lam(0x2b3340)
  block(-20, 36, 190, 5, 14, glass); block(-20, 36, 190, 3.4, 16, pit, 5)

  function bridge(s, text, bg, fg) {
    const h = heading(s), g = new T.Group(), face = sign(text, bg, fg, 1024, 96, 76), side = lam(0x1a1a1e)
    const beam = new T.Mesh(new T.BoxGeometry(1.4, 2.4, WIDTH + 12), [face, face, side, side, side, side]); beam.position.y = 9.6
    for (const o of [-1, 1]) { const post = new T.Mesh(new T.BoxGeometry(1, 9, 1), side); post.position.set(0, 4.5, o * (WIDTH / 2 + 5)); g.add(post) }
    g.add(beam); g.position.copy(spot(s, 0)); g.rotation.y = -h; scene.add(g)
  }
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
      const leg = new T.Mesh(new T.BoxGeometry(.2, 1, .2), pit); leg.position.set(p.x, p.y + .5, p.z); scene.add(leg)
    })
    i += 14
  }

  // join all the plain boxes that share a material into one mesh, so the graphics card gets a few big jobs instead of hundreds
  const piles = new Map()
  for (const m of [...scene.children]) {
    if (!m.isMesh || m.isInstancedMesh || m.geometry.type !== 'BoxGeometry') continue
    m.updateMatrix()
    const g = m.geometry.toNonIndexed().applyMatrix4(m.matrix), parts = Array.isArray(m.material) ? m.geometry.groups.map((q) => [m.material[q.materialIndex], q.start, q.count]) : [[m.material, 0, g.attributes.position.count]]
    for (const [mat, from, count] of parts) {
      if (!piles.has(mat)) piles.set(mat, { position: [], normal: [], uv: [] })
      const p = piles.get(mat)
      for (const k in p) { const a = g.attributes[k]; p[k].push(a.array.slice(from * a.itemSize, (from + count) * a.itemSize)) }
    }
    scene.remove(m)
  }
  for (const [mat, p] of piles) {
    const g = new T.BufferGeometry()
    for (const k in p) { const all = new Float32Array(p[k].reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of p[k]) { all.set(a, o); o += a.length } g.setAttribute(k, new T.BufferAttribute(all, k === 'uv' ? 2 : 3)) }
    scene.add(new T.Mesh(g, mat))
  }

  // ==================== the car ====================
  function buildCar(ghost) {
    const mat = (c, shine = 60) => ghost ? new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .3, depthWrite: false }) : new T.MeshPhongMaterial({ color: c, shininess: shine, specular: 0x444444 })
    const red = mat(0xd0021b, 90), black = mat(0x18181c, 30), pale = mat(0xf5f5f5, 80), tyre = mat(0x1b1b1e, 8), metal = mat(0x55575f), yellow = mat(0xffd800)
    const car = new T.Group(), shell = new T.Group(); car.add(shell)
    // outline = [x, half width] from back to front, raised to a height with a bevel
    const slab = (outline, y, h, m, bev = .05) => {
      const s = new T.Shape(); outline.forEach(([x, w], i) => i ? s.lineTo(x, w) : s.moveTo(x, w)); [...outline].reverse().forEach(([x, w]) => s.lineTo(x, -w))
      const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: bev > 0, bevelSize: bev, bevelThickness: bev, bevelSegments: 2 })
      g.rotateX(Math.PI / 2); g.translate(0, y + h, 0)
      const q = new T.Mesh(g, m); q.castShadow = !ghost; shell.add(q); return q
    }
    const box = (x, y, z, l, h, w, m, ry = 0) => { const q = new T.Mesh(new T.BoxGeometry(l, h, w), m); q.position.set(x, y, z); q.rotation.y = ry; q.castShadow = !ghost; shell.add(q); return q }
    slab([[-2.15, .5], [-1.6, .72], [.7, .8], [1.05, .45]], .08, .05, black, .02)
    slab([[-2.2, .13], [-1.5, .3], [-.7, .62], [.35, .74], [.68, .6]], .2, .32, red)
    slab([[-1.9, .1], [-1, .3], [.1, .52], [.5, .5]], .52, .07, pale, .03)
    slab([[.3, .36], [1.2, .28], [2.5, .12]], .24, .26, red)
    slab([[-2.1, .05], [-1.1, .14], [-.35, .2]], .55, .34, red)
    box(-.36, .98, 0, .3, .2, .3, black)
    slab([[-.2, .22], [.1, .27], [.62, .24]], .56, .05, black, .02)
    const head = new T.Mesh(new T.SphereGeometry(.16, 14, 10), yellow); head.position.set(.08, .74, 0); shell.add(head)
    const halo = new T.Mesh(new T.TorusGeometry(.3, .035, 6, 18, Math.PI), black); halo.rotation.set(Math.PI / 2, 0, -Math.PI / 2); halo.scale.set(1, 1.5, 1); halo.position.set(.18, .84, 0); shell.add(halo)
    box(.63, .72, 0, .05, .24, .04, black)
    // front wing
    slab([[2.12, .95], [2.3, .95], [2.72, .25]], .12, .03, black, .01)
    slab([[2.05, .92], [2.18, .92], [2.42, .3]], .22, .03, red, .01)
    for (const o of [-1, 1]) { box(2.28, .24, o * .95, .55, .26, .04, black); box(-2.3, .72, o * .55, .55, .62, .04, black) }
    // rear wing
    box(-2.28, 1, 0, .34, .04, 1.1, black); box(-2.46, 1.09, 0, .2, .04, 1.1, red); box(-2.2, .5, 0, .2, .05, .9, black); box(-2.24, .75, 0, .1, .5, .06, black)
    // suspension
    for (const o of [-1, 1]) { box(1.62, .36, o * .45, .06, .04, .6, black, .25 * o); box(1.78, .3, o * .45, .06, .04, .6, black, -.25 * o); box(-1.55, .36, o * .5, .08, .05, .6, black) }
    if (!ghost) { // initials on the nose and the wing
      const tag = new T.Mesh(new T.PlaneGeometry(.52, .3), new T.MeshBasicMaterial({ transparent: true, map: canvasTex(128, 74, (g) => { g.fillStyle = '#fff'; g.font = 'italic 900 70px Archivo, Arial'; g.textAlign = 'center'; g.fillText('BP', 64, 62) }) }))
      tag.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); tag.position.set(1.35, .565, 0); shell.add(tag)
    }
    const lamp = new T.Mesh(new T.BoxGeometry(.05, .14, .14), new T.MeshBasicMaterial({ color: 0x4a0008, transparent: ghost, opacity: ghost ? 0 : 1 })); lamp.position.set(-2.4, .5, 0); shell.add(lamp)
    const wheels = []
    for (const [x, z, w] of [[1.68, .8, .36], [1.68, -.8, .36], [-1.58, .78, .46], [-1.58, -.78, .46]]) {
      const hub = new T.Group(), spin = new T.Group(); hub.position.set(x, .36, z); hub.add(spin); car.add(hub)
      const t = new T.Mesh(new T.CylinderGeometry(.36, .36, w, 22).rotateX(Math.PI / 2), tyre); t.castShadow = !ghost; spin.add(t)
      for (const o of [-1, 1]) {
        const band = new T.Mesh(new T.TorusGeometry(.285, .022, 5, 22), yellow); band.position.z = o * w / 2; spin.add(band)
        const rim = new T.Mesh(new T.CylinderGeometry(.21, .21, .02, 8).rotateX(Math.PI / 2), metal); rim.position.z = o * (w / 2 + .005); spin.add(rim)
      }
      wheels.push({ hub, spin, front: x > 0 })
    }
    car.scale.setScalar(1.22)
    car.userData = { shell, wheels, lamp }
    scene.add(car)
    return car
  }
  const carMesh = buildCar(false), ghostMesh = buildCar(true)

  return { scene, camera, sun, carMesh, ghostMesh, canvasTex, sunAt: [38, 70, -30], maxScale: 1.5 }
}
