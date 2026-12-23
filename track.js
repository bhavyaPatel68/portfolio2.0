// The page is one lap. This file works out a racing circuit that threads between the sections,
// draws it as SVG, and drives the car along it as you scroll.
{
  const main = document.querySelector('main')
  const holder = $('circuit')
  const NS = 'http://www.w3.org/2000/svg'
  const CAR = { w: 970, h: 460, body: 916, wide: 324 } // car.webp size, and the car itself inside its shadow
  const LEN = 1.72 // car length as a multiple of track width
  const STEP = 6   // px between samples along the track
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b)
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
  const f = (n) => n.toFixed(1)

  // ---------- car ----------
  const car = document.createElement('div')
  car.className = 'car'
  car.innerHTML = `<canvas width="720" height="280"></canvas><img src="assets/car.webp" alt=""><i class="rain-light"></i>`
  const S = 0.75 // car is laid out at this scale of the image, then scaled to the track
  const [sparkCv, carImg, rain] = car.children
  Object.assign(carImg.style, { width: CAR.w * S + 'px', left: -CAR.w * S / 2 + 'px', top: -CAR.h * S / 2 + 'px' })
  Object.assign(sparkCv.style, { left: -CAR.body * S / 2 - 660 + 'px', top: '-140px' })
  Object.assign(rain.style, { width: '10px', height: '18px', left: -CAR.body * S / 2 - 4 + 'px', top: '-9px' })

  // asphalt grain, made once
  const grain = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 160
    const g = c.getContext('2d'), d = g.createImageData(160, 160)
    for (let i = 0; i < d.data.length; i += 4) {
      const light = Math.random() > .5
      d.data[i] = d.data[i + 1] = d.data[i + 2] = light ? 255 : 0
      d.data[i + 3] = Math.random() ** 3 * (light ? 48 : 80)
    }
    g.putImageData(d, 0, 0)
    return c.toDataURL()
  })()

  let pts, knots, sectors, marks, startS, endS, builtW = 0, builtH = 0
  let s = null, speed = 0, shownMarks = 0, last = 0, running = false

  const top = (id) => $(id).getBoundingClientRect().top - main.getBoundingClientRect().top
  const at = (d) => pts[clamp(Math.round(d / STEP), 0, pts.length - 1)]

  function build() {
    const W = main.clientWidth, H = main.offsetHeight, vh = innerHeight
    builtW = W; builtH = H
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--lane);height:var(--hero-tw);margin-left:var(--tw)'
    main.append(probe)
    const lane = probe.offsetWidth, hw = probe.offsetHeight, tw = parseFloat(getComputedStyle(probe).marginLeft)
    probe.remove()
    const R = lane * .9, sway = (lane - tw) / 2 * .72
    const xr = W - lane / 2, xl = lane / 2

    // ---------- route ----------
    const path = document.createElementNS(NS, 'path')
    let d = '', x, y
    const len = () => { path.setAttribute('d', d); return path.getTotalLength() }
    const K = .5523
    const turnDown = (dir, r = R) => { d += `C${f(x + dir * r * K)} ${f(y)} ${f(x + dir * r)} ${f(y + r - r * K)} ${f(x + dir * r)} ${f(y + r)}`; x += dir * r; y += r }
    const turnAcross = (dir, r = R) => { d += `C${f(x)} ${f(y + r * K)} ${f(x + dir * r - dir * r * K)} ${f(y + r)} ${f(x + dir * r)} ${f(y + r)}`; x += dir * r; y += r }
    const lineX = (to) => { d += `L${f(to)} ${f(y)}`; x = to }
    const down = (to) => { // a run down the side lane, with esses if there's room
      const h = to - y, home = x, n = Math.max(1, Math.round(h / (lane * 2.3)))
      if (h <= 0) return
      for (let i = 1; i <= n; i++) {
        const nx = i === n ? home : home + (i % 2 ? 1 : -1) * sway, ny = y + h / n
        d += `C${f(x)} ${f(y + h / n / 2)} ${f(nx)} ${f(y + h / n / 2)} ${f(nx)} ${f(ny)}`
        x = nx; y = ny
      }
    }

    const heroBottom = top('about-me')
    const yh = heroBottom - hw / 2 - 48
    const bends = [top('skills'), top('projects'), top('contact')]
    const yf = H - hw / 2 - clamp(W * .035, 24, 50)

    x = -W * .5; y = yh; d = `M${f(x)} ${f(y)}`
    const small = W < 700, tight = small && hw > W * .25, x0 = W * (tight ? .27 : .34) // a big car on a small screen skips the start line to leave room for turn 1
    lineX(x0); startS = len()
    lineX(Math.max(small ? 0 : W * .5, x0 + hw * (LEN / 2 + (tight ? .1 : .58))))
    // Turn 1 narrows the wide grid straight into the side lane. Each edge is its own clean quarter curve, starting and
    // finishing level with the other, and the middle of the road is the average of the two.
    const ri = clamp(xr - tw / 2 - x, 16, hw - tw > 2 ? hw * .42 : R - tw / 2)
    lineX(xr - tw / 2 - ri); const taperA = len()
    const quarter = (y0, rx, ry) => [[x, y0], [x + rx * K, y0], [x + rx, y0 + ry - ry * K], [x + rx, y0 + ry]]
    const outerEdge = quarter(yh - hw / 2, tw + ri, hw + ri), innerEdge = quarter(yh + hw / 2, ri, ri)
    const middle = outerEdge.map((p, i) => p.map((v, j) => (v + innerEdge[i][j]) / 2))
    const bez = (c, u) => [0, 1].map((j) => (1 - u) ** 3 * c[0][j] + 3 * (1 - u) ** 2 * u * c[1][j] + 3 * (1 - u) * u * u * c[2][j] + u ** 3 * c[3][j])
    d += 'C' + middle.slice(1).map((p) => p.map(f).join(' ')).join(' '); [x, y] = middle[3]; const taperB = len()
    const reach = [0] // distance along the middle at each step of the curve
    for (let i = 1; i <= 200; i++) { const a = bez(middle, (i - 1) / 200), b = bez(middle, i / 200); reach.push(reach[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])) }
    const across = (q) => { // the line across the road at distance q through turn 1
      const g = (q - taperA) / (taperB - taperA) * reach[200]; let i = 1; while (i < 200 && reach[i] < g) i++
      const u = (i - 1 + (g - reach[i - 1]) / (reach[i] - reach[i - 1])) / 200, a = bez(outerEdge, u), b = bez(innerEdge, u)
      return [b[0] - a[0], b[1] - a[1]]
    }
    knots = [[0, startS], [Math.max(vh * .26, y - vh * .62), taperB]]
    sectors = []
    const signs = [taperA + (taperB - taperA) * .52]
    let side = 1
    for (const Y of bends) {
      down(Y - R); const a = len()
      turnAcross(-side); lineX(side > 0 ? xl + R : xr - R); const mid = len()
      turnDown(-side); const b = len()
      knots.push([Y - R - vh * .56, a], [Y + R - vh * .44, b])
      sectors.push((a + b) / 2); signs.push(a + R * .8, mid + R * .8)
      side = -side
    }
    const Rf = Math.max(R, hw * .8)
    down(yf - Rf); const c = len()
    turnAcross(1, Rf); const taperC = len(); signs.push(c + Rf * .8)
    const xEnd = W * .74
    lineX(Math.max(x + 1, xEnd)); endS = len()
    lineX(W * 1.5); const total = len()
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh)
    knots.push([Math.min(yf - Rf - vh * .56, maxScroll - 200), c], [maxScroll - 2, endS])
    for (let i = 1; i < knots.length; i++) knots[i][0] = Math.max(knots[i][0], knots[i - 1][0] + 1)
    sectors.length = 2 // three sectors, so two splits

    const L0 = hw * LEN, finishAt = Math.max(taperC, endS - L0 / 2 - hw * .52)

    // ---------- sample it ----------
    const width = (q) => q <= taperA ? hw : q < taperB ? Math.hypot(...across(q))
      : tw + (hw - tw) * ease((q - c) / Math.max(1, finishAt - c))
    pts = []
    for (let q = 0; q <= total; q += STEP) { const p = path.getPointAtLength(q); pts.push({ x: p.x, y: p.y, w: width(q) }) }
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1
      p.tx = (b.x - a.x) / l; p.ty = (b.y - a.y) / l; p.room = p.w
      const q = i * STEP
      if (q > taperA && q < taperB) { const [cx, cy] = across(q); p.room = p.tx * cy - p.ty * cx; p.tx = cy / p.w; p.ty = -cx / p.w }
    })
    pts.forEach((p, i) => { // road width the car is sized to: the narrowest under it, from its middle to its front axle
      let lo = 0, hi = p.room
      for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (at(i * STEP + m * LEN * .32).room >= m) lo = m; else hi = m }
      p.fit = hi
    })
    pts.forEach((p, i) => { p.rear = at(i * STEP + p.fit * LEN * .32).fit }) // its size as the rear tyres pass this spot
    pts.forEach((p, i) => { // signed curvature: positive turns right
      const a = pts[Math.max(0, i - 5)], b = pts[Math.min(pts.length - 1, i + 5)]
      p.k = (a.tx * b.ty - a.ty * b.tx) / (10 * STEP)
    })

    // ---------- draw it ----------
    const off = (p, o) => `${f(p.x - p.ty * o)} ${f(p.y + p.tx * o)}` // +o is the driver's right
    const ribbon = (k, extra = 0) => 'M' + pts.map((p) => off(p, p.w * k + extra)).join('L') + 'L' + [...pts].reverse().map((p) => off(p, -p.w * k - extra)).join('L') + 'Z'

    // a point e px outside the road edge, square to that edge even where the road is changing width
    const rim = (i, sd) => { const p = pts[clamp(i, 0, pts.length - 1)]; return [p.x - p.ty * sd * p.w / 2, p.y + p.tx * sd * p.w / 2] }
    const beyond = (i, sd, e) => {
      const [x0, y0] = rim(i, sd), a = rim(i - 1, sd), b = rim(i + 1, sd), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return `${f(x0 - (b[1] - a[1]) / l * sd * e)} ${f(y0 + (b[0] - a[0]) / l * sd * e)}`
    }

    // kerbs go on the inside of any bend that lasts long enough to need one
    const inKerb = []
    for (let i = 0, from = -1; i < pts.length; i++) {
      const on = Math.abs(pts[i].k) * pts[i].w > .12 && (from < 0 || Math.sign(pts[i].k) === Math.sign(pts[from].k))
      if (on && from < 0) from = i
      if (!on && from >= 0) { if (i - from > tw / 4) inKerb.fill(true, from, i); from = -1 }
      inKerb[i] = false
    }
    const kerb = ['', '']
    const block = Math.max(2, Math.round(tw / 45))
    for (let i = 0; i + block < pts.length; i += block) {
      const p = pts[i], q = pts[i + block], bend = Math.abs(p.k) * p.w, inner = Math.sign(p.k)
      const n = (i / block) % 2
      const slab = (sd) => { kerb[n] += `M${beyond(i, sd, 0)}L${beyond(i, sd, p.w * .1)}L${beyond(i + block, sd, q.w * .1)}L${beyond(i + block, sd, 0)}Z` }
      if (inKerb[i]) slab(inner)
      if (bend > .42) slab(-inner)
    }

    let runoff = '' // painted run-off stripes round the outside of the proper corners
    for (let j = 0; j < 4; j++) {
      let pen = false
      pts.forEach((p, i) => {
        const on = Math.abs(p.k) * p.w > .42
        if (on) runoff += (pen ? 'L' : 'M') + beyond(i, -Math.sign(p.k), p.w * .22 + j * tw * .13)
        pen = on
      })
    }

    const chequer = (from, cell, rows) => {
      let out = ''
      const p = at(from), n = Math.round(p.w / cell), c2 = p.w / n
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) if ((r + i) % 2) out += `M${f(p.x + r * c2)} ${f(p.y - p.w / 2 + i * c2)}h${f(c2)}v${f(c2)}h${f(-c2)}z`
      return out
    }
    const nose = at(startS + L0 / 2 + hw * .05)
    const slot = `M${f(nose.x)} ${f(nose.y - hw * .4)}h${f(hw * .035)}v${f(hw * .8)}h${f(-hw * .035)}zM${f(nose.x - hw * .4)} ${f(nose.y - hw * .4)}h${f(hw * .4)}v${f(hw * .025)}h${f(-hw * .4)}zM${f(nose.x - hw * .4)} ${f(nose.y + hw * .375)}h${f(hw * .4)}v${f(hw * .025)}h${f(-hw * .4)}z`

    let pools = ''
    for (let q = 0; q < total; q += tw * 3) { const p = at(q); pools += `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(p.w * 1.25)}" fill="url(#lamp)"/>` }

    // tyre marks: short pieces switched on as the car passes, so only a little repaints at a time
    const piece = 5
    let trail = ''
    for (let i = 0; i + piece < pts.length; i += piece) {
      const run = pts.slice(i, i + piece + 1), o = LEN * .152
      const lineAt = (sd) => 'M' + run.map((p) => off(p, sd * p.rear * o)).join('L')
      trail += `<path class="mark" d="${lineAt(1)}${lineAt(-1)}" stroke-width="${f(run[0].rear * .075)}"/>`
    }

    const signSvg = small ? '' : signs.map((q, i) => {
      const p = at(q), o = -Math.sign(p.k) * (p.w * .5 + tw * .36)
      return `<g class="sign" transform="translate(${off(p, o).replace(' ', ',')})"><circle r="15"/><text y="5.500">${i + 1}</text></g>`
    }).join('')
    const paint = W < 1000 ? '' : `<text class="asphalt-text" font-size="${f(tw * .4)}" x="${f(W / 2)}" y="${f(bends[2] + tw * .14)}" text-anchor="middle">Forza Ferrari</text>`

    holder.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <pattern id="grain" width="160" height="160" patternUnits="userSpaceOnUse"><image href="${grain}" width="160" height="160"/></pattern>
        <radialGradient id="lamp"><stop stop-color="#fff6d8" stop-opacity=".3"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></radialGradient>
      </defs>
      <path class="runoff" stroke-width="${f(tw * .06)}" d="${runoff}"/>
      <path class="kerb-r" d="${kerb[0]}"/><path class="kerb-w" d="${kerb[1]}"/>
      <path class="edge" d="${ribbon(.5)}"/>
      <path class="asphalt" d="${ribbon(.475)}"/>
      <path class="rubber" d="${ribbon(.3)}"/><path class="rubber" d="${ribbon(.2)}"/>
      <path fill="url(#grain)" d="${ribbon(.475)}"/>
      <g class="paint"><path d="${slot}"/>${tight ? '' : `<path d="${chequer(startS + L0 / 2 + hw * .28, hw / 12, 3)}"/>`}<path d="${chequer(finishAt, hw / 12, 5)}"/></g>
      ${paint}
      <g>${trail}</g>
      <g class="pool">${pools}</g>
      ${signSvg}</svg>`
    holder.append(car)
    marks = [...holder.querySelectorAll('.mark')]
    marks.piece = piece * STEP
    shownMarks = 0
  }

  // ---------- where the car should be for a scroll position ----------
  function target() {
    const v = scrollY
    for (let i = 1; i < knots.length; i++) if (v <= knots[i][0]) {
      const [v0, s0] = knots[i - 1], [v1, s1] = knots[i]
      return s0 + (s1 - s0) * clamp((v - v0) / (v1 - v0), 0, 1)
    }
    return endS
  }

  function place() {
    // front and rear axles both sit on the racing line, so the car swings through corners properly
    const i0 = clamp(s / STEP, 0, pts.length - 1.001), n0 = Math.floor(i0), L = (pts[n0].fit + (pts[n0 + 1].fit - pts[n0].fit) * (i0 - n0)) * LEN
    const mix = (q) => { const i = clamp(q / STEP, 0, pts.length - 1.001), n = Math.floor(i), t = i - n, a = pts[n], b = pts[n + 1]; return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t] }
    const [ax, ay] = mix(s + L * .32), [bx, by] = mix(s - L * .32)
    car.style.transform = `translate3d(${(ax + bx) / 2}px,${(ay + by) / 2}px,0) rotate(${Math.atan2(ay - by, ax - bx)}rad) scale(${L / (CAR.body * S)})`
    const n = clamp(Math.floor((s - L * .3) / marks.piece), 0, marks.length)
    const first = Math.floor((startS - L * .3) / marks.piece)
    for (let i = shownMarks; i < n; i++) if (i >= first) marks[i].classList.add('on')
    for (let i = n; i < shownMarks; i++) marks[i].classList.remove('on')
    shownMarks = n
  }

  // ---------- sparks off the floor at speed ----------
  const g = sparkCv.getContext('2d')
  let sparks = []
  function drawSparks(dt, kmh) {
    if (calm) return
    if (kmh > 190) for (let i = 0; i < 4; i++) if (Math.random() < .55) sparks.push({ x: 700, y: 140 + (Math.random() - .5) * 90, vx: -(500 + Math.random() * 1100), vy: (Math.random() - .5) * 240, life: .2 + Math.random() * .3 })
    if (!sparks.length) return
    g.clearRect(0, 0, 720, 280)
    sparks = sparks.filter((p) => (p.life -= dt) > 0)
    g.lineWidth = 2.5; g.lineCap = 'round'
    for (const p of sparks) {
      p.x += p.vx * dt; p.y += p.vy * dt
      g.strokeStyle = p.life > .22 ? '#fff3b0' : p.life > .1 ? '#ffb020' : '#ff5a1f'
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * .016, p.y - p.vy * .016); g.stroke()
    }
  }

  // ---------- lap timing ----------
  const time = (ms, dp = 3) => { const t = ms / 1000, m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(dp).padStart(3 + dp, '0')}` }
  const lap = { on: false, t0: 0, splits: [] }
  const cells = ['s1', 's2', 's3'].map($)
  const saved = () => { try { return JSON.parse(load('lap')) || {} } catch (e) { return {} } }
  if (saved().best) { $('best').textContent = time(saved().best); $('best').className = '' }
  let hudAt = 0

  function timing(now) {
    if (s < startS + 3) { lap.on = false; lap.ready = true; lap.splits = [] }
    else if (lap.ready) { lap.ready = false; lap.on = true; lap.t0 = now }
    if (!lap.on) return
    const el = now - lap.t0
    if (lap.splits.length < 2 && s > sectors[lap.splits.length]) lap.splits.push(el)
    if (s > endS - 4 && lap.splits.length === 2) {
      lap.on = false
      const [a, b] = lap.splits, secs = [a, b - a, el - b], old = saved()
      const pb = !old.best || el < old.best
      cells.forEach((c, i) => { c.textContent = (secs[i] / 1000).toFixed(3); c.className = !old.secs || secs[i] < old.secs[i] ? 'purple' : 'yellow' })
      $('lap').textContent = time(el); $('lap').className = pb ? 'purple' : 'yellow'
      const best = pb ? el : old.best
      $('best').textContent = time(best); $('best').className = ''
      $('result-title').textContent = !old.best ? "Chequered flag. That's your first lap on the board." : pb ? 'Chequered flag. New personal best!' : `Chequered flag. ${((el - old.best) / 1000).toFixed(3)} s off your best.`
      store('lap', JSON.stringify({ best, secs: secs.map((v, i) => Math.min(v, old.secs ? old.secs[i] : v)) }))
      $('t-lap').textContent = time(el, 1)
    }
  }
  function hud(now, kmh) {
    if (now - hudAt < 80 && kmh) return
    hudAt = now
    $('t-speed').textContent = Math.round(Math.abs(kmh))
    $('t-gear').textContent = kmh < -4 ? 'R' : kmh < 4 ? 'N' : clamp(Math.ceil(kmh / 42), 1, 8)
    if (lap.on) $('t-lap').textContent = time(now - lap.t0, 1)
    else if (lap.ready) $('t-lap').textContent = '0:00.0'
  }

  // ---------- loop: only runs while something is moving or a lap is being timed ----------
  const tyres = document.querySelector('.tyres')
  function frame(now) {
    const dt = clamp((now - last) / 1000, .001, .2); last = now
    const to = target(), before = s
    s = calm ? to : s + (to - s) * (1 - Math.exp(-dt * 7))
    if (Math.abs(to - s) < .3) s = to
    const v = (s - before) / dt
    speed += (v - speed) * .2
    if (Math.abs(speed) < 2) speed = 0
    const kmh = clamp(speed * 5.5 / (at(s).w * LEN) * 3.6 * 2.2, -80, 342)
    if (s !== before) {
      place()
      tyres.style.setProperty('--roll', `${(s / at(s).w * 40).toFixed(1)}deg`)
    }
    timing(now); hud(now, kmh); drawSparks(dt, kmh)
    if (s !== to || speed || sparks.length || lap.on) requestAnimationFrame(frame)
    else running = false
  }
  function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame) } }

  function rebuild() {
    if (main.clientWidth === builtW && main.offsetHeight === builtH) return
    build(); s = target(); place(); wake()
  }
  rebuild()
  new ResizeObserver(rebuild).observe(main)
  addEventListener('scroll', wake, { passive: true })
}
