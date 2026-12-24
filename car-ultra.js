// The car for Ultra High graphics, shaped entirely in code. Loaded by world-real.js.
// x runs forwards, y up, z sideways, in metres. Almost everything is made for one side and mirrored.
export function makeCar({ T, canvasTex, ghost }) {
  const see = ghost && new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .16, depthWrite: false }), D = T.DoubleSide
  const V = (p) => new T.Vector3(...p), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), PI = Math.PI
  const RED = '#a8000d', WHITE = '#e9e9e6', YELLOW = '#f0bd00', INK = '#0e0f12', FONT = 'italic 900 %px Archivo, "Arial Black", Arial'
  let left = false // painting the left side, which is a mirror image apart from its words
  const word = (g, text, x, y, size, fill, wide = 9999, turn = 0) => { g.save(); g.translate(x, y); if (left) turn ? g.scale(1, -1) : g.scale(-1, 1); g.rotate(turn); g.fillStyle = fill; g.font = FONT.replace('%', size); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 0, wide); g.restore() }

  // ---------- materials ----------
  const paint = (o) => see || new T.MeshPhysicalMaterial({ side: D, roughness: .42, metalness: 0, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: .6, ...o })
  const plain = (color, roughness, metalness = 0, o = {}) => see || new T.MeshStandardMaterial({ side: D, color, roughness, metalness, envMapIntensity: .8, ...o })
  const weave = ghost ? null : canvasTex(64, 64, (g) => { // carbon fibre twill
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const up = (x + y) % 4 < 2, l = up ? 40 : 24; const f = g.createLinearGradient(x * 8, y * 8, x * 8 + (up ? 8 : 0), y * 8 + (up ? 0 : 8)); f.addColorStop(0, `rgb(${l - 8},${l - 7},${l - 5})`); f.addColorStop(.5, `rgb(${l + 8},${l + 9},${l + 12})`); f.addColorStop(1, `rgb(${l - 8},${l - 7},${l - 5})`); g.fillStyle = f; g.fillRect(x * 8, y * 8, 8, 8) }
  })
  if (weave) weave.wrapS = weave.wrapT = T.RepeatWrapping
  const carbon = see || new T.MeshPhysicalMaterial({ side: D, map: weave, roughness: .5, metalness: .1, clearcoat: .5, clearcoatRoughness: .2, envMapIntensity: .75 })
  const matt = plain(0x0c0c0e, .8), steel = plain(0xa9a7a2, .3, .95), burnt = plain(0x9c7a5c, .32, .95), rubber = plain(0x111113, .86), foam = plain(0x141416, .95), rimM = plain(0x1d1f23, .32, .7), gold = plain(0xd0a030, .3, .9), glass = plain(0x07080c, .06, .4, { envMapIntensity: 1.4 })
  const red = paint({ color: 0xa8000d }), white = paint({ color: 0xe0e0dc }), yellow = paint({ color: 0xf0bd00 }), mirror = plain(0xc8d0d8, .04, 1), suit = plain(0x9c0a12, .85)
  const lines = (g, list) => { g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = 2.2; for (const l of list) { g.beginPath(); l.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke() } }
  const rivets = (g, x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const t = i / (n - 1), x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.arc(x - .7, y - .7, 1.5, 0, 7); g.fill() } }
  // a picture for both sides of the car: draw() paints the right side, and the left gets a mirror image
  const livery = (w, h, draw) => ghost ? null : paint({ map: canvasTex(w, h * 2, (g) => { for (const k of [0, 1]) { g.save(); left = k > 0; if (k) { g.translate(0, h * 2); g.scale(1, -1) } g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore() } left = false }) })

  // ---------- tools ----------
  const car = new T.Group(), shell = new T.Group(), pile = new Map(); car.add(shell)
  const flat = (geo) => geo.index ? geo.toNonIndexed() : geo
  const boxUV = (g) => { // carbon weave laid on from whichever side each triangle faces
    const p = g.attributes.position.array, n = g.attributes.normal.array, uv = new Float32Array(p.length / 3 * 2)
    for (let i = 0; i < p.length; i += 9) { const a = [0, 1, 2].map((k) => Math.abs(n[i + k] + n[i + 3 + k] + n[i + 6 + k])), [u, v] = a[0] > a[1] && a[0] > a[2] ? [2, 1] : a[1] > a[2] ? [0, 2] : [0, 1]; for (let q = 0; q < 3; q++) { uv[(i / 3 + q) * 2] = p[i + q * 3 + u] / .07; uv[(i / 3 + q) * 2 + 1] = p[i + q * 3 + v] / .07 } }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return g
  }
  const flip = (g) => { const m = g.clone(), swap = (a, k) => { for (let i = 0; i < a.length; i += k * 3) for (let q = 0; q < k; q++) { const t = a[i + k + q]; a[i + k + q] = a[i + 2 * k + q]; a[i + 2 * k + q] = t } }; for (const n of ['position', 'normal']) { const a = m.attributes[n].array; for (let i = 2; i < a.length; i += 3) a[i] *= -1; swap(a, 3) } swap(m.attributes.uv.array, 2); return m }
  const store = (heap, mat, g) => { const p = heap.get(mat) || { position: [], normal: [], uv: [] }; for (const k in p) p[k].push(g.attributes[k].array); heap.set(mat, p) }
  const add = (mat, geo, both = false, heap = pile) => { const m = see || mat, g = flat(geo); if (m === carbon) boxUV(g); store(heap, m, g); if (both) store(heap, m, flip(g)) }
  const pour = (heap, into) => { for (const [mat, p] of heap) {
    const g = new T.BufferGeometry(); for (const k in p) { const all = new Float32Array(p[k].reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of p[k]) { all.set(a, o); o += a.length } g.setAttribute(k, new T.BufferAttribute(all, k === 'uv' ? 2 : 3)) }
    const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = !ghost; into.add(m)
  } }
  const curve = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
  const grid = (rows, uvs) => { const w = rows[0].length, pos = rows.flat(2), ix = []; for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1) } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uvs ? uvs.flat(2) : rows.flatMap((r, i) => r.flatMap((_, j) => [j / (w - 1), i / (rows.length - 1)])), 2)); g.setIndex(ix); g.computeVertexNormals(); return g }
  // smooth bodywork through a few hand-placed outlines: [x, [[height, half width], ...]] from the top of the section to the bottom
  const skin = (mat, keys, { cuts = 7, fine = 5 } = {}) => {
    const at = (i) => keys[clamp(i, 0, keys.length - 1)], M = keys[0][1].length, rows = [], uvs = [], X0 = keys.at(-1)[0], X1 = keys[0][0]
    for (let i = 0; i < keys.length - 1; i++) for (let c = 0; c < cuts + (i === keys.length - 2); c++) {
      const t = c / cuts, [a, b, d, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)], span = d[0] - b[0]
      // slopes allow for uneven spacing between outlines, so the surface doesn't ripple
      const mix = (f) => { const p = f(b), q = f(d), m0 = i ? (q - f(a)) / (d[0] - a[0]) * span : q - p, m1 = i < keys.length - 2 ? (f(e) - p) / (e[0] - b[0]) * span : q - p, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * q + (t3 - t2) * m1 }
      const x = b[0] + span * t, sec = Array.from({ length: M }, (_, k) => [mix((s) => s[1][k][0]), Math.max(0, mix((s) => s[1][k][1]))]), row = [], uv = []
      for (let k = 0; k < M - 1; k++) for (let q = 0; q < fine + (k === M - 2); q++) { const u = q / fine, s = (o) => sec[clamp(k + o, 0, M - 1)], v = (k + u) / (M - 1); row.push([x, curve(s(-1)[0], s(0)[0], s(1)[0], s(2)[0], u), Math.max(0, curve(s(-1)[1], s(0)[1], s(1)[1], s(2)[1], u))]); uv.push([(x - X0) / (X1 - X0), 1 - v * .5]) }
      rows.push(row); uvs.push(uv)
    }
    const g = grid(rows, uvs), n = g.attributes.normal, p = g.attributes.position
    for (let i = 0; i < n.count; i++) if (p.getZ(i) < 1e-4) { const l = Math.hypot(n.getX(i), n.getY(i)) || 1; n.setXYZ(i, n.getX(i) / l, n.getY(i) / l, 0) }
    const f = flat(g), left = flip(f), uv = left.attributes.uv.array; for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i]
    const m = see || mat; if (m === carbon) { boxUV(f); boxUV(left) } store(pile, m, f); store(pile, m, left)
    return rows
  }
  const sheet = (mat, rows, both = true, sub = 4) => { // a curved panel through rows of points
    const M = rows[0].length, pick = (r, k) => rows[clamp(r, 0, rows.length - 1)][clamp(k, 0, M - 1)], out = []
    for (let i = 0; i < rows.length - 1; i++) for (let c = 0; c < sub + (i === rows.length - 2); c++) { const t = c / sub; out.push(Array.from({ length: M }, (_, k) => [0, 1, 2].map((q) => curve(pick(i - 1, k)[q], pick(i, k)[q], pick(i + 1, k)[q], pick(i + 2, k)[q], t)))) }
    add(mat, grid(out), both)
  }
  // a wing: stations of [z, leading edge x, y, chord, angle, thickness, curve]
  const foil = (mat, st, both = true) => {
    const N = 9, rows = [], uvs = [], z0 = st[0][0], z1 = st.at(-1)[0], sub = 5, at = (i) => st[clamp(i, 0, st.length - 1)]
    for (let i = 0; i < st.length - 1; i++) for (let c = 0; c < sub + (i === st.length - 2); c++) {
      const t = c / sub, [z, x, y, ch, an, th, cam] = at(i).map((_, k) => k ? curve(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], t) : at(i)[0] + (at(i + 1)[0] - at(i)[0]) * t), row = [], uv = [], ca = Math.cos(an), sa = Math.sin(an)
      for (let k = 0; k <= N * 2; k++) { const top = k <= N, s = .5 - .5 * Math.cos(PI * (top ? k : 2 * N - k) / N), h = -cam * 4 * s * (1 - s) + (top ? 1 : -1) * th * (1.48 * Math.sqrt(s) - .63 * s - 1.76 * s * s + 1.42 * s ** 3 - .5 * s ** 4); row.push([x - (s * ca + h * sa) * ch, y + (s * sa + h * ca) * ch, z]); uv.push([(z - z0) / (z1 - z0), top ? .5 + s * .5 : s * .5]) }
      rows.push(row); uvs.push(uv)
    }
    add(mat, grid(rows, uvs), both)
    for (const r of [rows[0], rows.at(-1)]) add(mat, grid([r.slice(0, N + 1), r.slice(N).reverse()]), both)
  }
  const plate = (mat, pts, y, h, both = false) => { const s = new T.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(x, z) : s.moveTo(x, z)); add(mat, new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1 }).rotateX(PI / 2).translate(0, y + h, 0), both) }
  const box = (mat, x, y, z, l, h, w, both = false, rz = 0, ry = 0, heap) => add(mat, new T.BoxGeometry(l, h, w).rotateZ(rz).rotateY(ry).translate(x, y, z), both, heap)
  const arm = (mat, a, b, chord, thick, both = true) => { // a suspension arm with a teardrop-like flat section
    const p = V(a), d = V(b).sub(p), len = d.length(), y = d.normalize(), x = new T.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = new T.Vector3().crossVectors(x, y)
    add(mat, new T.CylinderGeometry(1, 1, len, 12, 1).translate(0, len / 2, 0).scale(chord, 1, thick).applyMatrix4(new T.Matrix4().makeBasis(x, y, z).setPosition(p)), both)
  }
  const tube = (mat, pts, r, both = false, seg = 40, sides = 12) => add(mat, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(V)), seg, r, sides), both)
  const ball = (mat, x, y, z, sx, sy, sz, both = false) => add(mat, new T.SphereGeometry(1, 30, 22).scale(sx, sy, sz).translate(x, y, z), both)

  // ---------- nose and cockpit sides ----------
  const noseArt = livery(2048, 512, (g, w, h) => { // left is the back of the cockpit, right is the nose tip; top is the car's centre line
    g.fillStyle = RED; g.fillRect(0, 0, w, h)
    g.fillStyle = WHITE; g.beginPath(); g.moveTo(0, 0); g.lineTo(1050, 0); g.lineTo(760, 86); g.lineTo(520, 178); g.lineTo(0, 196); g.fill()
    g.fillStyle = YELLOW; g.beginPath(); g.moveTo(1066, 0); g.lineTo(1100, 0); g.lineTo(780, 104); g.lineTo(530, 196); g.lineTo(0, 214); g.lineTo(0, 202); g.lineTo(524, 184); g.lineTo(766, 92); g.fill()
    g.fillStyle = INK; g.beginPath(); g.moveTo(0, 400); g.lineTo(900, 392); g.lineTo(1500, 420); g.lineTo(2048, 430); g.lineTo(2048, h); g.lineTo(0, h); g.fill()
    word(g, 'HOT LAP', 1010, 262, 74, WHITE); word(g, 'SPA', 1420, 262, 52, WHITE)
    word(g, 'BP', 1500, 0, 118, WHITE, 999, -PI / 2)
    lines(g, [[[1290, 0], [1290, 400]], [[700, 200], [700, 396]], [[1880, 0], [1880, h]], [[830, 150], [1130, 170], [1130, 0]]]); rivets(g, 1306, 30, 1306, 380, 8); rivets(g, 1274, 30, 1274, 380, 8)
  })
  skin(noseArt, [
    [2.7, [[.222, 0], [.221, .03], [.213, .052], [.19, .06], [.166, .052], [.15, .03], [.148, 0]]],
    [2.62, [[.262, 0], [.26, .055], [.246, .088], [.2, .1], [.16, .088], [.137, .055], [.134, 0]]],
    [2.3, [[.378, 0], [.375, .072], [.355, .113], [.29, .126], [.217, .114], [.178, .075], [.172, 0]]],
    [1.9, [[.505, 0], [.501, .088], [.475, .137], [.385, .152], [.285, .14], [.232, .095], [.225, 0]]],
    [1.45, [[.61, 0], [.606, .108], [.576, .168], [.46, .186], [.32, .174], [.25, .12], [.238, 0]]],
    [1, [[.664, 0], [.66, .135], [.627, .21], [.49, .238], [.3, .222], [.205, .155], [.19, 0]]],
    [.68, [[.688, 0], [.684, .16], [.65, .25], [.5, .28], [.28, .265], [.15, .19], [.135, 0]]],
    [.6, [[.692, .02], [.688, .17], [.654, .262], [.5, .29], [.28, .275], [.14, .2], [.12, 0]]],
    [.54, [[.694, .12], [.69, .2], [.656, .272], [.5, .298], [.28, .285], [.135, .21], [.115, 0]]],
    [.4, [[.698, .205], [.696, .24], [.66, .292], [.5, .31], [.28, .3], [.13, .22], [.11, 0]]],
    [.1, [[.72, .245], [.718, .276], [.676, .322], [.5, .328], [.28, .31], [.13, .22], [.11, 0]]],
    [-.2, [[.765, .24], [.762, .27], [.7, .33], [.5, .335], [.28, .32], [.13, .22], [.11, 0]]],
    [-.45, [[.83, .19], [.82, .22], [.72, .33], [.5, .34], [.28, .32], [.13, .22], [.11, 0]]]
  ])
  // inside the cockpit
  skin(matt, [[.6, [[.69, .02], [.6, .02], [.5, .015], [.49, 0]]], [.4, [[.697, .2], [.6, .19], [.44, .16], [.4, 0]]], [.1, [[.719, .24], [.6, .225], [.4, .19], [.36, 0]]], [-.2, [[.764, .235], [.6, .22], [.4, .19], [.36, 0]]], [-.45, [[.83, .185], [.7, .16], [.6, .1], [.58, 0]]]], { cuts: 4, fine: 2 })
  tube(foam, [[.2, .725, .222], [0, .75, .222], [-.17, .79, .19], [-.25, .81, .1], [-.27, .815, 0], [-.25, .81, -.1], [-.17, .79, -.19], [0, .75, -.222], [.2, .725, -.222]], .042)
  tube(carbon, [[.56, .7, .09], [.42, .706, .2], [.1, .728, .248], [-.2, .772, .243], [-.4, .82, .2]], .009, true, 30, 6)
  // the driver
  ball(suit, -.03, .53, 0, .15, .14, .2); ball(suit, -.01, .57, .15, .09, .08, .075, true)
  tube(suit, [[-.01, .57, .17], [.13, .53, .19], [.29, .6, .115]], .042, true, 14, 10); ball(matt, .31, .615, .105, .045, .04, .035, true)
  box(yellow, .06, .6, .065, .16, .008, .034, true, -.75)
  box(matt, .345, .62, 0, .028, .13, .2, false, .3); tube(foam, [[.335, .68, .09], [.33, .66, .13], [.35, .6, .135], [.36, .56, .1]], .016, true, 12, 8)
  const lcd = see || new T.MeshBasicMaterial({ map: canvasTex(128, 80, (g) => { g.fillStyle = '#04121a'; g.fillRect(0, 0, 128, 80); g.fillStyle = '#39d98a'; g.fillRect(6, 6, 116, 8); word(g, '8', 64, 48, 46, '#fff'); g.fillStyle = YELLOW; g.fillRect(8, 30, 26, 9); g.fillStyle = '#e33'; g.fillRect(94, 30, 26, 9) }) })
  add(lcd, new T.PlaneGeometry(.09, .056).rotateY(-PI / 2).rotateZ(.3).translate(.327, .632, 0))
  const lid = ghost ? null : paint({ map: canvasTex(1024, 512, (g) => { // helmet: straight ahead is the middle
    g.fillStyle = YELLOW; g.fillRect(0, 0, 1024, 512); g.fillStyle = WHITE; g.fillRect(0, 262, 1024, 64); g.fillStyle = RED; g.fillRect(0, 280, 1024, 28); g.fillRect(0, 392, 1024, 120)
    for (const x of [512, 0, 1024]) { g.fillStyle = RED; g.fillRect(x - 46, 0, 92, 200); g.fillStyle = WHITE; g.fillRect(x - 60, 0, 14, 200); g.fillRect(x + 46, 0, 14, 200) }
    word(g, 'BP', 256, 200, 92, INK); word(g, 'BP', 768, 200, 92, INK)
  }) })
  add(lid, new T.SphereGeometry(1, 36, 26).rotateY(PI).scale(.152, .142, .128).translate(.03, .795, 0))
  add(glass, new T.SphereGeometry(1, 30, 10, PI - 1.15, 2.3, 1.2, .52).scale(.156, .146, .132).translate(.032, .797, 0))
  ball(yellow, .115, .735, 0, .075, .055, .085)
  // halo
  const ring = [[-.36, .82, .265], [-.15, .885, .285], [.12, .925, .268], [.36, .938, .205], [.5, .935, .1], [.545, .932, 0]]
  tube(carbon, [...ring, ...ring.slice(0, -1).reverse().map(([x, y, z]) => [x, y, -z])], .027, false, 70, 14)
  arm(carbon, [.545, .93, 0], [.76, .68, 0], .034, .016, false); ball(carbon, .55, .93, 0, .05, .032, .06)
  tube(red, ring.slice(1, 5).map(([x, y, z]) => [x + .004, y + .012, z + .012]), .02, true, 24, 10)

  // ---------- engine cover ----------
  const coverArt = livery(1536, 512, (g, w, h) => { // left is the tail, right is the air intake
    g.fillStyle = RED; g.fillRect(0, 0, w, h)
    g.fillStyle = WHITE; g.beginPath(); g.moveTo(w, 0); g.lineTo(560, 0); g.lineTo(700, 190); g.lineTo(960, 330); g.lineTo(w, 390); g.fill()
    g.fillStyle = YELLOW; g.beginPath(); g.moveTo(536, 0); g.lineTo(506, 0); g.lineTo(664, 214); g.lineTo(950, 356); g.lineTo(w, 416); g.lineTo(w, 400); g.lineTo(956, 340); g.lineTo(686, 200); g.fill()
    word(g, 'BP', 1190, 206, 150, RED, 300); lines(g, [[[420, 0], [440, h]], [[930, 0], [930, 326]]]); rivets(g, 946, 24, 946, 320, 7)
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.62)'; g.beginPath(); g.ellipse(470 + i * 36, 330 + i * 8, 11, 34, .5, 0, 7); g.fill() }
  })
  skin(coverArt, [
    [-.34, [[1, 0], [.994, .062], [.955, .108], [.87, .118], [.78, .17], [.7, .27], [.45, .33]]],
    [-.5, [[1.012, 0], [1.004, .058], [.958, .108], [.865, .128], [.768, .19], [.69, .29], [.45, .335]]],
    [-.8, [[.985, 0], [.974, .046], [.92, .092], [.82, .128], [.715, .19], [.625, .285], [.42, .325]]],
    [-1.2, [[.895, 0], [.88, .034], [.82, .07], [.725, .113], [.625, .17], [.53, .25], [.35, .275]]],
    [-1.6, [[.765, 0], [.75, .03], [.7, .062], [.615, .098], [.53, .138], [.445, .185], [.3, .2]]],
    [-2, [[.61, 0], [.6, .036], [.572, .067], [.52, .09], [.46, .108], [.4, .125], [.3, .13]]],
    [-2.22, [[.535, 0], [.53, .036], [.514, .06], [.486, .072], [.455, .076], [.42, .07], [.4, .02]]]
  ])
  { // the air intake above the driver's head
    const rim = Array.from({ length: 25 }, (_, i) => { const a = i / 24 * PI * 2, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** .8 * .098, .905 + Math.sign(s) * Math.abs(s) ** .8 * .085] })
    add(white, grid([[-.36, 1.08], [-.325, 1.03], [-.315, .97], [-.335, .9]].map(([x, k]) => rim.map(([z, y]) => [x, .905 + (y - .905) * k, z * k]))))
    add(matt, grid([[-.335, .9], [-.42, .8], [-.42, .001]].map(([x, k]) => rim.map(([z, y]) => [x, .905 + (y - .905) * k, z * k]))))
    box(carbon, -.335, .905, 0, .03, .15, .008)
  }
  { // shark fin
    const s = new T.Shape(); [[-.95, .93], [-1.2, .955], [-1.72, .925], [-1.8, .9], [-1.86, .62], [-1.6, .7]].forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y))
    const finArt = ghost ? null : paint({ map: canvasTex(512, 256, (g) => { g.fillStyle = RED; g.fillRect(0, 0, 512, 256); word(g, 'BP', 205, 118, 92, WHITE); g.fillStyle = YELLOW; g.fillRect(0, 20, 512, 9) }) })
    for (const sd of [1, -1]) { const g = new T.ShapeGeometry(s), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, sd > 0 ? (p.getX(i) + 1.86) / .91 : 1 - (p.getX(i) + 1.86) / .91 - .27, (p.getY(i) - .62) / .335); g.translate(0, 0, .006 * sd); add(finArt, g) }
  }
  // on-board camera and aerials
  box(carbon, -.5, 1.05, 0, .06, .08, .025); add(yellow, new T.CapsuleGeometry(.022, .2, 4, 10).rotateX(PI / 2).scale(1.5, 1, 1).translate(-.5, 1.098, 0)); for (const o of [-1, 1]) add(glass, new T.CircleGeometry(.014, 12).rotateY(PI / 2).translate(-.466, 1.098, o * .075))
  tube(matt, [[1.25, .63, 0], [1.24, .82, 0]], .004, false, 2, 5); tube(matt, [[.86, .67, 0], [.85, .78, 0]], .005, false, 2, 5); box(matt, 1.24, .82, 0, .05, .006, .09)

  // ---------- sidepods, high at the front and cut away underneath ----------
  const podArt = livery(1536, 512, (g, w, h) => { // left is the tail, right is the intake
    g.fillStyle = RED; g.fillRect(0, 0, w, h)
    g.fillStyle = INK; g.beginPath(); g.moveTo(0, 340); g.lineTo(700, 402); g.lineTo(1200, 384); g.lineTo(w, 330); g.lineTo(w, h); g.lineTo(0, h); g.fill()
    g.fillStyle = WHITE; g.beginPath(); g.moveTo(0, 316); g.lineTo(700, 376); g.lineTo(1200, 358); g.lineTo(w, 302); g.lineTo(w, 318); g.lineTo(1200, 372); g.lineTo(700, 390); g.lineTo(0, 330); g.fill()
    word(g, 'BHAVYA PATEL', 1010, 262, 92, WHITE, 560); word(g, 'HOT LAP', 430, 262, 62, WHITE, 250)
    lines(g, [[[1330, 0], [1310, 350]], [[640, 0], [660, 370]]]); rivets(g, 1294, 20, 1276, 330, 7)
    for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(0,0,0,.66)'; g.beginPath(); g.ellipse(700 + i * 42, 76, 9, 38, .35, 0, 7); g.fill() } // cooling louvres
  })
  const mouth = [[.665, .27], [.676, .42], [.665, .565], [.612, .652], [.525, .662], [.452, .6], [.432, .45], [.43, .28]]
  skin(podArt, [
    [.52, mouth], [.42, [[.668, .27], [.682, .42], [.67, .578], [.612, .684], [.5, .692], [.396, .612], [.355, .45], [.34, .29]]],
    [.2, [[.668, .28], [.68, .42], [.665, .6], [.594, .716], [.44, .724], [.29, .612], [.22, .46], [.19, .31]]],
    [-.15, [[.655, .28], [.662, .42], [.64, .6], [.556, .73], [.38, .738], [.225, .625], [.15, .49], [.12, .33]]],
    [-.6, [[.62, .27], [.618, .39], [.585, .56], [.488, .69], [.325, .704], [.19, .615], [.13, .49], [.105, .32]]],
    [-1.05, [[.562, .23], [.55, .335], [.51, .455], [.42, .56], [.29, .574], [.185, .505], [.135, .4], [.11, .26]]],
    [-1.5, [[.488, .17], [.47, .24], [.432, .312], [.362, .37], [.275, .378], [.2, .335], [.158, .265], [.135, .17]]],
    [-1.95, [[.42, .09], [.408, .14], [.385, .18], [.342, .207], [.292, .21], [.247, .19], [.215, .15], [.2, .09]]]
  ])
  { // intake lip and the dark duct behind it
    const loop = []; for (let k = 0; k < mouth.length - 1; k++) for (let q = 0; q < 5; q++) loop.push([0, 1].map((c) => curve(...[-1, 0, 1, 2].map((o) => mouth[clamp(k + o, 0, mouth.length - 1)][c]), q / 5))); loop.push(mouth.at(-1), [.55, .27], mouth[0])
    const cy = .555, cz = .46, sc = (x, k) => loop.map(([y, z]) => [x, cy + (y - cy) * k, cz + (z - cz) * k])
    add(red, grid([sc(.52, 1), sc(.536, .97), sc(.534, .92), sc(.51, .885)]), true); add(matt, grid([sc(.51, .885), sc(.34, .72), sc(.34, .001)]), true)
  }
  // mirrors
  const pod = new T.SphereGeometry(1, 20, 14).scale(.055, .042, .1).translate(.5, .8, .63); add(red, pod, true); box(mirror, .44, .8, .63, .012, .056, .15, true)
  arm(carbon, [.49, .675, .5], [.5, .775, .58], .022, .006); arm(carbon, [.52, .67, .27], [.5, .795, .56], .016, .006)

  // ---------- floor, vanes, diffuser ----------
  plate(carbon, [[-1.95, .5], [-1.6, .54], [-1.42, .76], [-.2, .8], [.42, .78], [.66, .62], [1, .2], [1, -.2], [.66, -.62], [.42, -.78], [-.2, -.8], [-1.42, -.76], [-1.6, -.54], [-1.95, -.5]], .055, .022)
  plate(plain(0x5a4632, .8), [[-1.7, .14], [1.02, .14], [1.02, -.14], [-1.7, -.14]], .035, .016)
  sheet(carbon, [[[.45, .075, .77], [.45, .1, .795], [.45, .14, .8]], [[-.3, .075, .79], [-.3, .11, .815], [-.3, .15, .815]], [[-1, .075, .77], [-1, .125, .8], [-1, .17, .79]], [[-1.4, .075, .75], [-1.4, .12, .77], [-1.4, .19, .75]]])
  for (const [z, x, h] of [[.3, 1, .2], [.42, .92, .23], [.54, .82, .25]]) sheet(carbon, [[[x, .07, z], [x - .02, h, z - .02]], [[x - .2, .07, z + .04], [x - .2, h + .06, z + .015]], [[x - .42, .07, z + .11], [x - .4, h + .02, z + .08]]])
  sheet(carbon, [[[.9, .1, .7], [.86, .32, .69], [.8, .47, .67]], [[.74, .08, .76], [.72, .33, .755], [.7, .54, .73]], [[.56, .08, .79], [.58, .3, .785], [.62, .5, .76]]]) // the tall board ahead of the sidepod
  for (let i = 0; i < 4; i++) foil(carbon, [[.5, .72 - i * .02, .13 + i * .065, .16, .1, .07, .04], [.78, .7 - i * .02, .125 + i * .07, .2, .14, .07, .04]])
  arm(carbon, [.72, .5, .74], [.6, .52, .3], .02, .007)
  sheet(carbon, [[[-1.65, .06, 0], [-1.65, .06, .3], [-1.65, .06, .52]], [[-2, .13, 0], [-2, .13, .3], [-2, .13, .5]], [[-2.4, .31, 0], [-2.4, .3, .3], [-2.38, .28, .48]]])
  sheet(carbon, [[[-1.65, .05, .52], [-1.65, .1, .53]], [[-2, .045, .5], [-2, .24, .51]], [[-2.4, .07, .48], [-2.4, .33, .49]]])
  for (const z of [.12, .24, .36]) sheet(carbon, [[[-1.8, .05, z * .9], [-1.8, .08, z * .9]], [[-2.1, .06, z], [-2.1, .17, z]], [[-2.44, .1, z * 1.06], [-2.4, .3, z * 1.06]]])

  // ---------- front wing: swept planes that meet under the nose, with flared endplates ----------
  foil(carbon, [[0, 2.72, .098, .3, .06, .07, .05], [.3, 2.7, .095, .32, .07, .07, .06], [.62, 2.6, .08, .34, .09, .07, .07], [.93, 2.47, .075, .36, .1, .06, .05]])
  foil(carbon, [[.115, 2.44, .16, .2, .3, .06, .07], [.4, 2.42, .15, .22, .34, .06, .08], [.7, 2.31, .13, .22, .36, .06, .08], [.92, 2.2, .115, .22, .32, .05, .06]])
  const flapArt = ghost ? null : paint({ map: canvasTex(512, 256, (g) => { g.fillStyle = RED; g.fillRect(0, 0, 512, 256); g.fillStyle = WHITE; g.fillRect(0, 0, 512, 12); g.fillRect(0, 128, 512, 12); g.fillStyle = YELLOW; g.fillRect(420, 0, 92, 256) }) })
  foil(flapArt, [[.125, 2.27, .245, .17, .5, .06, .08], [.4, 2.23, .245, .19, .56, .06, .09], [.7, 2.13, .22, .19, .56, .06, .09], [.915, 2.03, .19, .18, .48, .05, .06]])
  for (const z of [.3, .62]) { box(carbon, 2.3, .15, z, .2, .07, .007, true, .3); box(steel, 2.17, .235, z, .05, .016, .012, true, .5) }
  sheet(carbon, [[[2.56, .04, .93], [2.5, .1, .925], [2.42, .15, .92]], [[2.3, .035, .955], [2.28, .16, .935], [2.24, .27, .915]], [[2.06, .035, .975], [2.05, .18, .945], [2.03, .33, .905]], [[1.88, .05, 1], [1.87, .18, .965], [1.86, .3, .92]]])
  plate(carbon, [[2.52, .92], [2.3, 1], [1.9, 1.02], [1.88, .94]], .035, .008, true)
  for (const y of [.09, .15]) sheet(red, [[[2.44, y - .012, .935], [2.44, y + .012, .934]], [[2.2, y + .01, .957], [2.2, y + .034, .954]], [[1.96, y + .02, .976], [1.96, y + .044, .97]]])
  for (const z of [.045]) box(carbon, 2.55, .13, z, .16, .06, .012, true)

  // ---------- rear wing, exhaust and tail ----------
  foil(carbon, [[-.55, -2.18, .9, .36, .1, .08, .1], [-.3, -2.17, .885, .37, .1, .09, .11], [0, -2.16, .88, .38, .1, .09, .11], [.3, -2.17, .885, .37, .1, .09, .11], [.55, -2.18, .9, .36, .1, .08, .1]], false)
  const nameArt = ghost ? null : paint({ map: canvasTex(1024, 256, (g) => { g.fillStyle = RED; g.fillRect(0, 0, 1024, 256); g.fillStyle = WHITE; g.fillRect(0, 128, 1024, 8); word(g, 'BHAVYA PATEL', 512, 196, 92, WHITE, 760); left = true; word(g, 'BHAVYA PATEL', 512, 64, 84, WHITE, 720); left = false }) })
  if (nameArt) Object.assign(nameArt, { emissive: new T.Color(.16, .16, .16), emissiveMap: nameArt.map }) // it's always in its own shade from behind
  foil(nameArt, [[-.55, -2.49, .955, .24, .62, .06, .1], [0, -2.485, .945, .25, .64, .06, .1], [.55, -2.49, .955, .24, .62, .06, .1]], false)
  sheet(carbon, [[[-2.12, 1.05, .556], [-2.42, 1.09, .558], [-2.74, 1.11, .56]], [[-2.1, .88, .562], [-2.42, .88, .564], [-2.74, .9, .564]], [[-2.14, .72, .552], [-2.4, .7, .554], [-2.7, .74, .556]], [[-2.2, .56, .51], [-2.38, .53, .512], [-2.58, .56, .515]], [[-2.2, .4, .455], [-2.34, .37, .457], [-2.48, .38, .46]], [[-2.12, .27, .43], [-2.26, .24, .43], [-2.4, .26, .435]]])
  sheet(red, [[[-2.13, 1.05, .562], [-2.42, 1.09, .564], [-2.74, 1.11, .566]], [[-2.115, .97, .567], [-2.42, .985, .569], [-2.74, 1.01, .57]]]); sheet(yellow, [[[-2.115, .96, .568], [-2.42, .975, .57], [-2.74, 1, .571]], [[-2.112, .945, .568], [-2.42, .96, .57], [-2.74, .985, .571]]])
  sheet(carbon, [[[-2.02, .5, .075], [-2.16, .46, .075]], [[-2.12, .68, .085], [-2.24, .66, .085]], [[-2.14, .82, .09], [-2.3, .82, .09]], [[-2.2, .91, .09], [-2.4, .91, .09]]])
  add(burnt, new T.CylinderGeometry(.052, .06, .42, 26, 1, true).rotateZ(PI / 2 + .09).translate(-2.3, .475, 0)); add(matt, new T.CylinderGeometry(.045, .045, .3, 20, 1, true).rotateZ(PI / 2 + .09).translate(-2.33, .478, 0)); add(steel, new T.TorusGeometry(.0525, .005, 8, 26).rotateY(PI / 2).rotateZ(.09).translate(-2.508, .456, 0))
  skin(carbon, [[-1.9, [[.4, 0], [.395, .1], [.33, .125], [.24, .11], [.22, 0]]], [-2.3, [[.375, 0], [.37, .055], [.32, .07], [.27, .06], [.26, 0]]], [-2.62, [[.365, 0], [.362, .045], [.315, .056], [.27, .045], [.265, 0]]], [-2.64, [[.33, 0], [.328, .01], [.315, .012], [.302, .01], [.3, 0]]]], { cuts: 4, fine: 4 })
  const lamp = new T.Mesh(new T.BoxGeometry(.03, .085, .075), new T.MeshBasicMaterial({ color: 0x4a0008, transparent: !!ghost, opacity: ghost ? 0 : 1 })); lamp.position.set(-2.645, .315, 0); shell.add(lamp)

  // ---------- suspension ----------
  const FX = 1.64, RX = -1.98
  for (const [a, b] of [[[1.95, .47, .13], [FX + .05, .47, .66]], [[1.32, .5, .17], [FX - .05, .47, .66]], [[1.92, .25, .12], [FX + .05, .22, .67]], [[1.28, .25, .15], [FX - .05, .22, .67]]]) arm(carbon, a, b, .034, .011)
  arm(carbon, [1.56, .56, .15], [FX, .26, .65], .022, .013); arm(carbon, [1.84, .4, .14], [FX + .12, .4, .66], .02, .01)
  for (const [a, b] of [[[-1.62, .43, .16], [RX + .05, .47, .58]], [[-2.18, .42, .07], [RX - .05, .47, .58]], [[-1.55, .24, .2], [RX + .05, .23, .58]], [[-2.25, .27, .08], [RX - .05, .23, .58]]]) arm(carbon, a, b, .036, .012)
  arm(carbon, [-1.72, .24, .17], [RX, .44, .57], .022, .013); arm(steel, [RX, .345, .1], [RX, .355, .58], .026, .026)

  pour(pile, shell)

  // ---------- wheels ----------
  const wall = see || new T.MeshStandardMaterial({ side: D, roughness: .72, envMapIntensity: .7, map: canvasTex(2048, 128, (g) => { // the tyre wall, unrolled
    g.fillStyle = '#141416'; g.fillRect(0, 0, 2048, 128); g.fillStyle = 'rgba(255,255,255,.05)'; for (const y of [14, 22, 112]) g.fillRect(0, y, 2048, 2)
    for (const k of [0, 1]) { const x = k * 1024; word(g, 'HOT LAP', x + 256, 66, 62, YELLOW, 330); word(g, 'BP', x + 770, 66, 62, WHITE); g.fillStyle = YELLOW; g.fillRect(x + 476, 56, 190, 20); g.fillRect(x + 872, 56, 120, 20) }
  }) })
  const disc = plain(0x4a4643, .5, .6), wheels = []
  for (const [x, z, w, r] of [[FX, .805, .31, .355], [FX, -.805, .31, .355], [RX, .765, .41, .36], [RX, -.765, .41, .36]]) {
    const hub = new T.Group(), spin = new T.Group(), e = w / 2, o = Math.sign(z), heap = new Map(), still = new Map(), lathe = (mat, pts) => add(mat, new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), 56).rotateX(PI / 2).scale(1, 1, o), false, heap)
    hub.position.set(x, r, z); hub.add(spin); car.add(hub)
    lathe(rubber, [[r - .075, -e + .004], [r - .035, -e - .004], [r - .012, -e + .02], [r - .002, -e + .06], [r, -e + .11], [r, e - .11], [r - .002, e - .06], [r - .012, e - .02]])
    lathe(wall, [[r - .012, e - .02], [r - .03, e - .002], [r - .06, e + .006], [r - .088, e + .001], [r - .108, e - .016]])
    lathe(rimM, [[r - .108, e - .016], [r - .118, e - .012], [r - .126, e - .03], [r - .13, e - .07], [r - .135, 0], [r - .1, -e + .02]]); lathe(gold, [[r - .11, e - .014], [r - .114, e - .009], [r - .119, e - .014]])
    lathe(matt, [[r - .11, -e + .03], [.05, -e + .05]])
    const R = r - .128, zf = e - .058 // spokes, in pairs
    for (let i = 0; i < 10; i++) for (const k of [-1, 1]) { const a = i * PI / 5, p = [Math.cos(a) * .045, Math.sin(a) * .045, (zf + .012) * o], q = [Math.cos(a + k * .13) * R, Math.sin(a + k * .13) * R, zf * o], d = V(q).sub(V(p)), len = d.length(); d.normalize(); const zz = new T.Vector3(0, 0, 1).addScaledVector(d, -d.z).normalize(), xx = new T.Vector3().crossVectors(d, zz); add(rimM, new T.BoxGeometry(.014, len, .028).translate(0, len / 2, 0).applyMatrix4(new T.Matrix4().makeBasis(xx, d, zz).setPosition(V(p))), false, heap) }
    add(rimM, new T.CylinderGeometry(.05, .062, .04, 24).rotateX(PI / 2 * o).translate(0, 0, (zf + .006) * o), false, heap); add(o > 0 ? red : gold, new T.CylinderGeometry(.022, .03, .036, 6).rotateX(PI / 2 * o).translate(0, 0, (zf + .034) * o), false, heap)
    pour(heap, spin)
    const at = zf - .06 // brake disc, caliper and the duct on the inside of the wheel
    add(disc, new T.CylinderGeometry(.15, .15, .026, 36).rotateX(PI / 2).translate(0, 0, (at - .015) * o), false, still); box(red, -.12, .05, (at - .015) * o, .06, .13, .055, false, 0, 0, still)
    add(carbon, new T.CylinderGeometry(r - .14, r - .16, .09, 32).rotateX(PI / 2 * o).translate(0, 0, (-e + .0) * o), false, still)
    box(carbon, .12, .04, (-e - .05) * o, .16, .2, .035, false, 0, 0, still); box(carbon, -.06, .13, (-e - .05) * o, .26, .008, .09, false, .15, 0, still)
    pour(still, hub)
    wheels.push({ hub, spin, front: x > 0, disc: at + .004 })
  }
  car.scale.setScalar(1.15)
  car.userData = { shell, wheels, lamp }
  return car
}
