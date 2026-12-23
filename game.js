// Hot Lap: draws Spa in 3D and runs the time trial. The track and handling are in spa.js.
(async () => {
  const $ = (id) => document.getElementById(id)
  const body = document.body
  const { track, line, N, WIDTH, KERB, WALL, step, spawn, robot, wrap } = Spa
  const LAP = Spa.length, DT = 1 / 120, SPLITS = 200
  const MEDALS = [['Gold', 105], ['Silver', 113], ['Bronze', 125]]
  const CORNERS = [[120, 'La Source'], [400, ''], [840, 'Eau Rouge'], [965, 'Raidillon'], [1260, 'Kemmel Straight'], [2130, 'Les Combes'], [2425, 'Malmedy'], [2640, ''], [2780, 'Bruxelles'], [3020, ''], [3540, 'Pouhon'], [4040, ''], [4220, 'Fagnes'], [4600, ''], [4700, 'Campus'], [4900, 'Stavelot'], [5160, ''], [5380, 'Paul Frère'], [5640, 'Blanchimont'], [6120, ''], [6420, 'Bus Stop'], [6720, '']]
  const SECTORS = [2300, 5000]
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b)
  const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} }
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) } catch (e) { return null } }

  if (matchMedia('(pointer: coarse)').matches) body.classList.add('is-touch')
  MEDALS.forEach(([, t], i) => { $('m' + i).textContent = fmt(t).slice(0, -4) })

  let T, renderer
  try {
    T = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js')
    renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' })
  } catch (e) {
    console.error(e)
    $('go').textContent = "Can't start"
    $('menu-sub').textContent = T ? "This browser can't show 3D graphics, so the game can't run here." : "The 3D library didn't load. Check your connection and refresh."
    return
  }

  // ==================== scene ====================
  const SKY = 0xb9cfdb
  const scene = new T.Scene()
  scene.background = new T.Color(SKY)
  scene.fog = new T.Fog(SKY, 260, 950)
  const camera = new T.PerspectiveCamera(56, 1, 1, 1500)
  renderer.setPixelRatio(Math.min(devicePixelRatio, body.classList.contains('is-touch') ? 1.6 : 2))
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
  const spots = [], many = body.classList.contains('is-touch') ? 2600 : 4600
  for (let tries = 0; spots.length < many && tries < many * 5; tries++) {
    const s = rnd() * LAP, p = spot(s, (rnd() < .5 ? -1 : 1) * (34 + rnd() ** 1.6 * 130))
    if (clear(p.x, p.z, 33) && seats.every((q) => q.distanceToSquared(p) > 700)) spots.push(p)
  }
  const woods = new T.InstancedMesh(tree, lam(0xffffff, { flatShading: true }), spots.length)
  const m4 = new T.Matrix4(), col = new T.Color()
  spots.forEach((p, i) => {
    const k = .8 + rnd() * .9
    m4.makeRotationY(rnd() * 6).scale(new T.Vector3(k, k * (.85 + rnd() * .4), k)).setPosition(p.x, land(p.x, p.z)[0] - 1.2, p.z)
    woods.setMatrixAt(i, m4); woods.setColorAt(i, col.setHSL(.29 + rnd() * .07, .34 + rnd() * .12, .2 + rnd() * .1))
  })
  scene.add(woods)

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

  // ---------- skid marks, smoke, racing line ----------
  const SK = 900, skPos = new Float32Array(SK * 18), skGeo = new T.BufferGeometry()
  skGeo.setAttribute('position', new T.BufferAttribute(skPos, 3).setUsage(T.DynamicDrawUsage))
  const skids = new T.Mesh(skGeo, new T.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: .4, depthWrite: false, side: T.DoubleSide })); skids.frustumCulled = false; scene.add(skids)
  let skN = 0, skLast = [null, null]
  function skid(car, on) {
    const c = Math.cos(car.h), s = Math.sin(car.h)
    for (const [k, o] of [[0, -.95], [1, .95]]) {
      if (!on) { skLast[k] = null; continue }
      const x = car.x - c * 1.9 - s * o, z = car.z - s * 1.9 + c * o, y = car.y - car.pitch * 1.9 + .035, p = skLast[k]
      if (p) {
        if (Math.hypot(x - p[0], z - p[1]) < .8) continue
        const i = (skN++ % SK) * 18, wx = -s * .24, wz = c * .24
        skPos.set([p[0] - wx, p[2], p[1] - wz, x - wx, y, z - wz, x + wx, y, z + wz, p[0] - wx, p[2], p[1] - wz, x + wx, y, z + wz, p[0] + wx, p[2], p[1] + wz], i)
        skGeo.attributes.position.needsUpdate = true
      }
      skLast[k] = [x, z, y]
    }
  }
  const puffTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
  const puffs = Array.from({ length: 36 }, () => { const p = new T.Sprite(new T.SpriteMaterial({ map: puffTex, transparent: true, opacity: 0, depthWrite: false })); p.life = 0; p.visible = false; scene.add(p); return p })
  let puffN = 0
  function puff(car, dusty) {
    const p = puffs[puffN++ % puffs.length], c = Math.cos(car.h), s = Math.sin(car.h), o = Math.random() < .5 ? -.95 : .95
    p.position.set(car.x - c * 2 - s * o, car.y + .5, car.z - s * 2 + c * o); p.life = 1; p.visible = true
    p.material.color.set(dusty ? 0xb7a67c : 0xffffff)
  }

  const AHEAD = 74, lnPos = new Float32Array(AHEAD * 6), lnCol = new Float32Array(AHEAD * 6), lnGeo = new T.BufferGeometry()
  lnGeo.setAttribute('position', new T.BufferAttribute(lnPos, 3)); lnGeo.setAttribute('color', new T.BufferAttribute(lnCol, 3))
  lnGeo.setIndex(Array.from({ length: AHEAD - 1 }, (_, i) => [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]).flat())
  const guide = new T.Mesh(lnGeo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .8, depthWrite: false, side: T.DoubleSide })); guide.frustumCulled = false; scene.add(guide)
  const GREEN = [.1, .72, .25], YELLOW = [1, .75, 0], RED = [1, .05, .05]
  function drawGuide(car) {
    for (let k = 0; k < AHEAD; k++) {
      const n = (car.i + 2 + k) % N, p = line[n], y = track[n].y + .05, w = .32, over = car.v - p.v * .97
      const c = over > 3.5 ? RED : over > -2.5 && p.v < 84 ? YELLOW : GREEN
      lnPos.set([p.x + Math.sin(p.h) * w, y, p.z - Math.cos(p.h) * w, p.x - Math.sin(p.h) * w, y, p.z + Math.cos(p.h) * w], k * 6)
      lnCol.set([...c, ...c], k * 6)
    }
    lnGeo.attributes.position.needsUpdate = lnGeo.attributes.color.needsUpdate = true
  }

  // ==================== game state ====================
  let mode = 'menu', car, prev, lap, demo = true
  const opts = Object.assign({ top: false, line: true, ghost: true, sound: false }, read('hotlap-options'))
  let best = read('hotlap-best-v2')

  // the first ghost is the robot driving at a pace you can beat
  function robotLap(pace) {
    const c = spawn(LAP - 240, 45), out = { t: 0, splits: [], path: [] }
    let on = false, last = c.s
    for (let k = 0, n = 0; k < 120 * 240; k++) {
      step(c, robot(c, pace), DT)
      if (last - c.s > LAP / 2) { if (on) return out; on = true }
      last = c.s
      if (!on) continue
      if (n++ % 12 === 0) out.path.push(+c.x.toFixed(1), +c.z.toFixed(1), +c.h.toFixed(3))
      out.t += DT
      while (out.splits.length <= c.s / LAP * SPLITS && out.splits.length < SPLITS) out.splits.push(+out.t.toFixed(3))
    }
    return out
  }
  const pacer = robotLap(.84)
  let ghost = best || pacer

  const freshLap = () => ({ on: false, t: 0, splits: [], path: [], n: 0, strikes: 0, dead: false, out: false })
  function reset() {
    car = spawn(LAP - 240, 45); prev = { ...car }; lap = freshLap(); ghost = best || pacer
    skLast = [null, null]; camYaw = car.h
    $('time').textContent = '0:00.000'; $('delta').textContent = ''; $('delta').className = 'delta'
    $('ref').textContent = best ? `Best ${fmt(best.t)}` : `Pace car ${fmt(pacer.t)}`
  }

  let noteTimer
  function note(text, cls = '', ms = 2200) {
    $('note').textContent = text; $('note').className = 'note ' + cls
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').textContent = '' }, ms)
  }
  const medalFor = (t) => MEDALS.find(([, m]) => t <= m)
  function showBest() {
    $('best').textContent = best ? fmt(best.t) : 'No time yet'
    document.querySelectorAll('.medals > div').forEach((d, i) => d.classList.toggle('won', !!best && i < 3 && best.t <= MEDALS[i][1]))
  }

  function finish(t) {
    lap.path.push(+car.x.toFixed(1), +car.z.toFixed(1), +car.h.toFixed(3))
    if (lap.dead) return note(`${fmt(t)}\nDeleted: track limits`, 'bad', 3800)
    const medal = medalFor(t), old = best, gain = old ? old.t - t : 0
    if (!old || t < old.t) {
      best = { t, splits: lap.splits, path: lap.path }; save('hotlap-best-v2', best); ghost = best
      $('ref').textContent = `Best ${fmt(t)}`
      const won = medal && (!old || medalFor(old.t) !== medal)
      note(`${fmt(t)}\n${won ? `${medal[0]} medal!` : old ? `New best by ${gain.toFixed(3)} s` : 'First time on the board'}`, 'best', 4200)
    } else note(`${fmt(t)}\n${(-gain).toFixed(3)} s off your best`, '', 3600)
    showBest()
  }

  function tick() {
    prev = { x: car.x, y: car.y, z: car.z, h: car.h, s: car.s, pitch: car.pitch }
    step(car, demo ? robot(car, .93) : input(), DT)
    if (demo) return
    const jump = prev.s - car.s
    if (jump > LAP / 2) { // crossed the line going the right way
      const past = clamp(car.s / Math.max(car.v, 1), 0, DT) // time since actually crossing
      if (lap.on) finish(+(lap.t + DT - past).toFixed(3))
      else note('Go!', '', 900)
      const strikes = car.grass
      lap = freshLap(); lap.on = true; lap.t = past; lap.out = strikes
    } else if (jump < -LAP / 2) { lap = freshLap(); note('Wrong way', 'bad') }
    else if (lap.on) lap.t += DT
    if (!lap.on) return
    if (lap.n++ % 12 === 0) lap.path.push(+car.x.toFixed(1), +car.z.toFixed(1), +car.h.toFixed(3))
    while (lap.splits.length <= car.s / LAP * SPLITS && lap.splits.length < SPLITS) lap.splits.push(+lap.t.toFixed(3))
    if (car.grass && !lap.out) {
      lap.out = true
      if (!lap.dead) {
        lap.strikes++
        if (lap.strikes > 3) { lap.dead = true; note('Lap deleted: track limits', 'bad') } else note(`Track limits ${lap.strikes} of 3`, '', 1300)
      }
    } else if (!car.grass && Math.abs(car.off) < WIDTH / 2) lap.out = false
  }

  // ==================== input ====================
  const keys = {}, thumb = { id: null, x0: 0, v: 0 }
  let braking = false
  const KEY = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'd' }
  function input() {
    const pad = navigator.getGamepads && [...navigator.getGamepads()].find((p) => p && p.mapping === 'standard')
    if (pad) {
      const x = pad.axes[0], dead = Math.abs(x) < .1 ? 0 : (Math.abs(x) - .1) / .9
      const gas = pad.buttons[7].value || +pad.buttons[0].pressed, brk = pad.buttons[6].value || +pad.buttons[1].pressed
      if (dead || gas || brk) return { steer: Math.sign(x) * dead ** 1.4, gas, brake: brk, analog: true }
    }
    if (body.classList.contains('is-touch') && !keys.u && !keys.d && !keys.l && !keys.r) return { steer: thumb.v, gas: braking ? 0 : 1, brake: +braking, analog: true }
    return { steer: (keys.r ? 1 : 0) - (keys.l ? 1 : 0), gas: keys.u ? 1 : 0, brake: keys.d ? 1 : 0 }
  }
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) mode === 'race' ? pause() : mode === 'pause' && start(false); return }
    if (mode !== 'race') return
    if (KEY[e.code]) { keys[KEY[e.code]] = true; e.preventDefault() }
    else if (e.repeat) return
    else if (e.code === 'KeyR') { reset(); note('Flying lap: clock starts at the line', '', 1800) }
    else if (e.code === 'KeyC') toggle('top')
    else if (e.code === 'KeyL') toggle('line')
    else if (e.code === 'KeyG') toggle('ghost')
    else if (e.code === 'KeyM') toggle('sound')
  })
  addEventListener('keyup', (e) => { if (KEY[e.code]) keys[KEY[e.code]] = false })
  const letGo = () => { for (const k in keys) keys[k] = false; braking = false; thumb.v = 0; thumb.id = null; $('knob').style.display = 'none'; $('brake').classList.remove('on') }
  addEventListener('blur', letGo)

  const zone = $('steer'), knob = $('knob')
  zone.addEventListener('pointerdown', (e) => {
    if (thumb.id !== null) return
    thumb.id = e.pointerId; thumb.x0 = e.clientX; thumb.v = 0; try { zone.setPointerCapture(e.pointerId) } catch (x) {}
    zone.classList.add('used')
    const r = zone.getBoundingClientRect(); knob.style.cssText = `display:block;left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`
  })
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== thumb.id) return
    const reach = 62, d = e.clientX - thumb.x0
    if (Math.abs(d) > reach) thumb.x0 = e.clientX - Math.sign(d) * reach // drag the centre along so turning back is instant
    const v = clamp((e.clientX - thumb.x0) / reach, -1, 1)
    thumb.v = Math.sign(v) * Math.abs(v) ** 1.25
    knob.style.left = e.clientX - zone.getBoundingClientRect().left + 'px'
  })
  const lift = (e) => { if (e.pointerId === thumb.id) { thumb.id = null; thumb.v = 0; knob.style.display = 'none' } }
  zone.addEventListener('pointerup', lift); zone.addEventListener('pointercancel', lift)
  const bk = $('brake')
  bk.addEventListener('pointerdown', (e) => { braking = true; bk.classList.add('on'); try { bk.setPointerCapture(e.pointerId) } catch (x) {} })
  for (const t of ['pointerup', 'pointercancel']) bk.addEventListener(t, () => { braking = false; bk.classList.remove('on') })
  document.addEventListener('contextmenu', (e) => { if (body.classList.contains('is-touch') && mode === 'race') e.preventDefault() })

  // ==================== sound: a small synth, off until asked for ====================
  let audio
  function initAudio() {
    const ac = new (window.AudioContext || window.webkitAudioContext)(), out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination)
    const low = ac.createBiquadFilter(); low.type = 'lowpass'; low.Q.value = 2
    const eng = ac.createGain(); low.connect(eng).connect(out)
    const osc = [['sawtooth', 1, .5], ['sawtooth', 1.505, .28], ['square', .5, .3]].map(([type, mul, g]) => { const o = ac.createOscillator(), a = ac.createGain(); o.type = type; a.gain.value = g; o.connect(a).connect(low); o.start(); return [o, mul] })
    const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const noise = ac.createBufferSource(), band = ac.createBiquadFilter(), sq = ac.createGain(); noise.buffer = buf; noise.loop = true; band.type = 'bandpass'; band.Q.value = 5; band.frequency.value = 950; sq.gain.value = 0
    noise.connect(band).connect(sq).connect(out); noise.start()
    audio = { ac, out, low, osc, sq, eng }
  }
  const gearOf = (kmh) => clamp(1 + Math.floor(kmh / 41), 1, 8)
  function sound(kmh, screech) {
    if (!audio) return
    const t = audio.ac.currentTime, on = opts.sound && mode === 'race', g = gearOf(kmh), rev = clamp(.45 + .55 * (kmh - (g - 1) * 41) / 41, .3, 1.05)
    audio.out.gain.setTargetAtTime(on ? .11 : 0, t, .05)
    for (const [o, mul] of audio.osc) o.frequency.setTargetAtTime((70 + 190 * rev) * mul, t, .03)
    audio.low.frequency.setTargetAtTime(500 + 1900 * rev * (.35 + .65 * car.gas), t, .04)
    audio.eng.gain.setTargetAtTime(.45 + .55 * car.gas, t, .05)
    audio.sq.gain.setTargetAtTime(screech ? .55 : 0, t, .05)
  }

  // ==================== menu ====================
  const LABEL = { top: (v) => `Camera: ${v ? 'overhead' : 'chase'}`, line: (v) => `Racing line: ${v ? 'on' : 'off'}`, ghost: (v) => `Ghost: ${v ? 'on' : 'off'}`, sound: (v) => `Sound: ${v ? 'on' : 'off'}` }
  const BTN = { top: $('o-cam'), line: $('o-line'), ghost: $('o-ghost'), sound: $('o-sound') }
  function showOpts() { for (const k in BTN) { BTN[k].textContent = LABEL[k](opts[k]); if (k !== 'top') BTN[k].setAttribute('aria-pressed', opts[k]) } }
  function toggle(k) {
    opts[k] = !opts[k]; save('hotlap-options', opts); showOpts()
    if (mode === 'race') note(LABEL[k](opts[k]), '', 1000)
    if (k === 'sound' && opts.sound) wakeAudio()
  }
  const wakeAudio = () => { if (!audio) initAudio(); audio.ac.resume() }
  for (const k in BTN) BTN[k].addEventListener('click', () => toggle(k))

  function start(fresh) {
    mode = 'race'; demo = false; letGo(); body.classList.remove('in-menu'); document.activeElement.blur()
    if (opts.sound) wakeAudio()
    if (fresh) { reset(); note('Flying lap: clock starts at the line', '', 2200) }
  }
  function pause() {
    mode = 'pause'; letGo(); body.classList.add('in-menu')
    $('menu-title').textContent = 'Paused'; $('menu-sub').textContent = 'The clock is stopped too.'
    $('go').textContent = 'Carry on'; $('restart').hidden = false; showBest(); $('go').focus()
  }
  $('go').addEventListener('click', () => start(mode !== 'pause'))
  $('restart').addEventListener('click', () => start(true))
  $('pause').addEventListener('click', pause)
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'race') pause() })

  // ---------- map ----------
  const xs = track.map((p) => p.x), zs = track.map((p) => p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), mw = Math.max(...xs) - x0, mh = Math.max(...zs) - z0
  const poly = track.filter((_, i) => i % 4 === 0).map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' ')
  $('map').setAttribute('viewBox', `${x0 - 50} ${z0 - 50} ${mw + 100} ${mh + 100}`)
  $('map').innerHTML = `<polygon points="${poly}" fill="none" stroke="#0d0d0f" stroke-width="62" stroke-linejoin="round"/><polygon points="${poly}" fill="none" stroke="#fff" stroke-width="26" stroke-linejoin="round"/><circle id="dot-g" r="34" fill="#9aa3b2" stroke="#0d0d0f" stroke-width="10"/><circle id="dot" r="46" fill="#d5001c" stroke="#fff" stroke-width="14"/>`

  // ==================== drawing ====================
  // distance round the lap the ghost has reached at time t, from its saved splits
  function ghostAt(t) { const s = ghost.splits; let i = 0; while (i < s.length - 1 && s[i + 1] < t) i++; return i / SPLITS * LAP }
  function heightNear(c) {
    let b = c.i, bd = 1e9
    for (let o = -14; o <= 28; o++) { const i = (c.i + o + N) % N, d = (track[i].x - c.x) ** 2 + (track[i].z - c.z) ** 2; if (d < bd) { bd = d; b = i } }
    const p = track[b], along = Math.cos(p.h) * (c.x - p.x) + Math.sin(p.h) * (c.z - p.z)
    return [p.y + p.g * clamp(along, -4, 4), p.g]
  }
  let hill = 0, dip = 0, camYaw = 0, back = 13, shake = 0, last = 0, acc = 0, hudAt = 0
  const look = new T.Vector3()
  function size() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
  addEventListener('resize', size)

  function pose(mesh, x, y, z, h, pitch) { mesh.position.set(x, y, z); mesh.rotation.set(0, -h, Math.atan(pitch), 'YZX') }

  function draw(dt, a) {
    const x = prev.x + (car.x - prev.x) * a, z = prev.z + (car.z - prev.z) * a, h = prev.h + wrap(car.h - prev.h) * a, y = prev.y + (car.y - prev.y) * a, pitch = prev.pitch + (car.pitch - prev.pitch) * a
    const v = Math.abs(car.v), u = carMesh.userData
    pose(carMesh, x, y, z, h, pitch)
    if (dt) {
      u.shell.position.y += (clamp(-car.heave * .0035, -.06, .05) - u.shell.position.y) * Math.min(1, dt * 12) // squashed in dips, light over crests
      u.shell.rotation.z += (clamp(car.acc * .0011, -.045, .03) - u.shell.rotation.z) * Math.min(1, dt * 12) // nose dips under braking
      u.shell.rotation.x += (clamp(car.lat * .0012, -.05, .05) - u.shell.rotation.x) * Math.min(1, dt * 10)  // leans in corners
      for (const w of u.wheels) { if (w.front) w.hub.rotation.y = -car.steer * (.42 - .26 * Math.min(1, v / 80)); w.spin.rotation.z -= car.v / .44 * dt }
    }
    u.lamp.material.color.set(car.brake > .1 ? 0xff2020 : 0x4a0008)

    // ghost
    let show = false
    if (opts.ghost && lap && lap.on && !demo) {
      const f = lap.t * 10, i = Math.floor(f), p = ghost.path, k = i * 3
      if (k + 5 < p.length) {
        const t = f - i, gx = p[k] + (p[k + 3] - p[k]) * t, gz = p[k + 1] + (p[k + 4] - p[k + 1]) * t
        const gc = { x: gx, z: gz, i: Math.floor(ghostAt(lap.t) / track.gap) % N }; const gy = heightNear(gc)
        pose(ghostMesh, gx, gy[0], gz, p[k + 2] + wrap(p[k + 5] - p[k + 2]) * t, gy[1]); show = Math.hypot(gx - x, gz - z) > 3.5
        $('dot-g').setAttribute('cx', gx); $('dot-g').setAttribute('cy', gz)
      }
    }
    ghostMesh.visible = show; $('dot-g').style.display = show ? '' : 'none'

    // tyres
    const sliding = v > 8 && (Math.abs(car.slip) > .085 || (car.brake > .7 && v > 26) || (car.gas > .8 && Math.abs(car.steer) > .85 && v < 30))
    if (dt) {
      skid(car, sliding && !car.grass)
      if ((sliding && Math.random() < dt * 26) || (car.grass && v > 12 && Math.random() < dt * 40)) puff(car, car.grass)
      for (const p of puffs) if (p.life > 0) { p.life -= dt * 1.5; p.visible = p.life > 0; p.material.opacity = Math.max(0, p.life) * .38; const k = 1.4 + (1 - p.life) * 4; p.scale.set(k, k, 1); p.position.y += dt * 1.2 }
    }
    guide.visible = opts.line && !demo
    if (guide.visible) drawGuide(car)

    // camera: sits behind, swings a beat late, and slides closer under braking so you feel the stop
    if (dt) {
      camYaw = wrap(camYaw + wrap(h + car.slip * .4 - camYaw) * (1 - Math.exp(-dt * 7)))
      back += (13.5 + v * .035 + clamp(car.acc * .045, -2.6, .7) - back) * (1 - Math.exp(-dt * 5))
      if (!calm) shake = Math.max(shake * Math.exp(-dt * 9), car.kerb && v > 10 ? .055 : 0, car.grass && v > 5 ? .1 : 0, car.hit > 2 ? Math.min(.6, car.hit * .03) : 0)
    }
    const c = Math.cos(camYaw), s = Math.sin(camYaw), jx = (Math.random() - .5) * shake, jy = (Math.random() - .5) * shake
    const tall = camera.aspect < .9 ? 1.25 : 1
    if (dt) { // tilt part of the way with the hill, so climbs still loom and drops still fall away
      hill += (pitch - hill) * (1 - Math.exp(-dt * 2.6))
      dip += (clamp(car.heave * .035, -.9, .7) - dip) * (1 - Math.exp(-dt * 5))
    }
    if (demo && !opts.top) { camera.position.set(x - c * 17 + s * 7, y + 10 - hill * 17, z - s * 17 - c * 7); look.set(x + c * 8, y + hill * 8, z + s * 8) }
    else if (opts.top) { const up = (62 + v * .55) * tall, f = 16 + v * .34; camera.position.set(x + c * (f - 9), y + up, z + s * (f - 9)); look.set(x + c * f, y, z + s * f) }
    else {
      const b = back * tall, f = 15 + v * .06, up = (8.6 + v * .022) * tall - dip
      camera.position.set(x - c * b + jx, y + up - hill * b * .5 + jy, z - s * b + jx); look.set(x + c * f, y + .6 + hill * f * .5, z + s * f)
    }
    camera.lookAt(look)
    const wide = innerWidth > 900 && demo // keep the car clear of the menu panel
    camera.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * .19 : 0, 0, innerWidth, innerHeight)
    const fov = opts.top ? 50 : 54 + v * .13; if (Math.abs(camera.fov - fov) > .05) { camera.fov = fov; camera.updateProjectionMatrix() }
    sun.target.position.set(x, y, z); sun.position.set(x + 38, y + 70, z - 30)
    renderer.render(scene, camera)
    return sliding
  }

  function hud(now) {
    if (now - hudAt < 45) return
    hudAt = now
    const kmh = Math.abs(car.v) * 3.6
    $('speed').textContent = Math.round(kmh)
    $('gear').textContent = car.v < -.5 ? 'R' : gearOf(kmh)
    $('p-gas').style.setProperty('--v', car.gas); $('p-brake').style.setProperty('--v', car.brake)
    $('dot').setAttribute('cx', car.x); $('dot').setAttribute('cy', car.z)
    const name = [...CORNERS].reverse().find(([s]) => car.s >= s); const t = name ? name[1] : ''
    if ($('corner').textContent !== t) $('corner').textContent = t
    if (!lap.on) return
    $('time').textContent = fmt(lap.t)
    const i = lap.splits.length - 1
    if (i > 2 && ghost.splits[i] !== undefined) {
      const d = lap.splits[i] - ghost.splits[i]
      $('delta').textContent = (d < 0 ? '-' : '+') + Math.abs(d).toFixed(2); $('delta').className = 'delta ' + (d < 0 ? 'up' : 'down')
    } else $('delta').textContent = ''
  }

  function frame(now) {
    requestAnimationFrame(frame)
    const dt = Math.min((now - last) / 1000, .1); last = now
    const moving = mode !== 'pause'
    if (moving) { acc += dt; while (acc >= DT) { tick(); acc -= DT } }
    const sl = draw(moving ? dt : 0, moving ? acc / DT : 1)
    if (mode === 'race') hud(now)
    sound(Math.abs(car.v) * 3.6, sl)
  }

  size(); showOpts(); showBest(); reset()
  car = spawn(700, 70); prev = { ...car }; camYaw = car.h // the robot drives behind the menu, starting above Eau Rouge
  $('go').disabled = false; $('go').textContent = 'Start the lap'; $('go').focus({ preventScroll: true })
  requestAnimationFrame((t) => { last = t; frame(t) })
})()
