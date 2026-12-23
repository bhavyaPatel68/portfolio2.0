// Spa-Francorchamps and the car physics. No drawing in here, so it can be tested on its own.
// Layout: real coordinates from github.com/bacinger/f1-circuits (MIT, (c) Tomislav Bacinger),
// turned into metres. x points east, z points south, and the first point is the start line.
const Spa = (() => {
  const RAW = [[-254,-807],[-367,-1006],[-369,-1014],[-364,-1022],[-353,-1026],[-341,-1023],[-304,-1004],[-213,-960],[-170,-934],[-124,-900],[-84,-866],[-51,-831],[122,-624],[134,-612],[155,-599],[193,-575],[209,-559],[223,-537],[232,-517],[237,-494],[242,-453],[245,-438],[250,-425],[260,-407],[346,-270],[400,-183],[415,-150],[425,-126],[436,-87],[505,152],[610,514],[634,601],[635,615],[633,631],[624,644],[612,654],[597,663],[587,671],[581,682],[576,698],[577,713],[598,807],[597,824],[594,838],[583,855],[569,866],[330,1031],[315,1037],[300,1038],[284,1033],[271,1024],[262,1010],[258,996],[257,982],[262,968],[270,954],[282,944],[387,879],[398,868],[404,856],[407,843],[406,826],[362,699],[349,647],[318,487],[303,395],[300,379],[292,362],[282,349],[267,334],[250,323],[232,316],[213,313],[150,308],[126,311],[104,317],[82,327],[64,339],[43,358],[30,378],[15,405],[-44,553],[-97,685],[-108,706],[-122,720],[-140,730],[-159,735],[-176,736],[-193,732],[-208,726],[-232,710],[-248,703],[-267,700],[-287,702],[-304,708],[-319,718],[-329,730],[-341,747],[-438,899],[-447,908],[-459,914],[-473,917],[-489,916],[-503,910],[-569,862],[-607,834],[-617,821],[-627,806],[-633,791],[-637,774],[-638,756],[-635,734],[-628,716],[-620,693],[-607,657],[-584,616],[-559,581],[-521,539],[-458,477],[-421,449],[-390,430],[-228,346],[-204,331],[-182,314],[-162,294],[-144,273],[-128,251],[-106,211],[-88,172],[-48,82],[-41,63],[-37,42],[-36,16],[-40,-8],[-64,-69],[-90,-137],[-121,-222],[-129,-253],[-137,-290],[-142,-325],[-144,-354],[-154,-490],[-152,-499],[-147,-506],[-138,-508],[-124,-506],[-109,-506],[-99,-508],[-92,-515],[-91,-523],[-95,-534],[-147,-619]]
  // Height above the lowest point (Stavelot), in metres, at distances round the lap. Based on EU-DEM and SRTM
  // survey data, tidied where trees and buildings confused it, with Raidillon at its reported 17% or so.
  const HILLS = [[0, 52], [120, 54], [240, 57], [330, 55.5], [420, 52], [520, 46], [620, 39.5], [720, 33], [800, 28], [865, 24], [915, 22.5], [955, 25], [1000, 32], [1050, 40.5], [1100, 49], [1145, 55.5], [1195, 59.5], [1270, 62.5], [1400, 68.5], [1600, 74.5], [1800, 81.5], [2000, 89], [2150, 95], [2260, 98], [2360, 98.5], [2450, 100.5], [2540, 102], [2640, 100], [2750, 95], [2860, 88], [2950, 82], [3040, 78], [3130, 73], [3230, 64.5], [3330, 56.5], [3430, 50], [3550, 43.5], [3640, 37], [3750, 28], [3850, 20.5], [3950, 15], [4080, 11.5], [4200, 12.5], [4330, 14], [4450, 11], [4600, 8.5], [4760, 6.5], [4860, 3], [4960, 0], [5040, 1.5], [5160, 4.5], [5300, 8.5], [5450, 14], [5600, 20], [5750, 26], [5880, 30], [6000, 32], [6150, 36], [6300, 41], [6430, 46], [6560, 48], [6700, 48.5], [6830, 50]]
  const WIDTH = 15    // the real track is mostly 12 to 14 m
  const KERB = 1.6
  const WALL = 24     // centre line to barrier
  const GAP = 3       // metres between samples

  // ---------- smooth closed curve through the real points, sampled evenly ----------
  function spline(p) {
    const n = p.length, out = []
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((o) => p[(i + o + n) % n])
      const t1 = Math.hypot(b[0] - a[0], b[1] - a[1]) ** .5, t2 = t1 + Math.hypot(c[0] - b[0], c[1] - b[1]) ** .5, t3 = t2 + Math.hypot(d[0] - c[0], d[1] - c[1]) ** .5
      const mix = (u, v, s, e, t) => [0, 1].map((k) => (u[k] * (e - t) + v[k] * (t - s)) / (e - s))
      for (let j = 0; j < 40; j++) {
        const t = t1 + (t2 - t1) * j / 40
        const A = mix(a, b, 0, t1, t), B = mix(b, c, t1, t2, t), C = mix(c, d, t2, t3, t)
        out.push(mix(mix(A, B, 0, t2, t), mix(B, C, t1, t3, t), t1, t2, t))
      }
    }
    return out
  }
  function resample(p, gap) {
    const q = [...p, p[0]], L = [0]
    for (let i = 1; i < q.length; i++) L.push(L[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]))
    const total = L.at(-1), n = Math.round(total / gap), out = []
    for (let i = 0, j = 0; i < n; i++) {
      const s = i * total / n
      while (L[j + 1] < s) j++
      const t = (s - L[j]) / (L[j + 1] - L[j] || 1)
      out.push([q[j][0] + (q[j + 1][0] - q[j][0]) * t, q[j][1] + (q[j + 1][1] - q[j][1]) * t])
    }
    return out
  }
  const soften = (p, r) => p.map((_, i) => {
    let x = 0, z = 0, w = 0
    for (let o = -r; o <= r; o++) { const g = r + 1 - Math.abs(o), q = p[(i + o + p.length) % p.length]; x += q[0] * g; z += q[1] * g; w += g }
    return [x / w, z / w]
  })
  const shape = (p) => { // add heading, curvature and distance
    const n = p.length, gap = p.reduce((s, a, i) => s + Math.hypot(a[0] - p[(i + 1) % n][0], a[1] - p[(i + 1) % n][1]), 0) / n
    const out = p.map(([x, z], i) => { const a = p[(i - 1 + n) % n], b = p[(i + 1) % n]; return { x, z, h: Math.atan2(b[1] - a[1], b[0] - a[0]), s: i * gap } })
    out.forEach((q, i) => { q.k = wrap(out[(i + 2) % n].h - out[(i - 2 + n) % n].h) / (4 * gap) })
    out.gap = gap; out.length_m = gap * n
    return out
  }
  const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))

  const track = shape(resample(soften(resample(spline(RAW), GAP), 3), GAP))
  const N = track.length
  {
    // smooth the hills, then give every sample a height, a gradient and how sharply that gradient is changing
    const n = HILLS.length, L = track.length_m, raw = track.map((p) => {
      let j = n - 1; while (HILLS[j][0] > p.s) j--
      const g = (k) => { const m = ((k % n) + n) % n; return [HILLS[m][0] + Math.floor(k / n) * L, HILLS[m][1]] }
      const [a, b, c, d] = [g(j - 1), g(j), g(j + 1), g(j + 2)], w = c[0] - b[0], u = (p.s - b[0]) / w
      const m0 = (c[1] - a[1]) / (c[0] - a[0]) * w, m1 = (d[1] - b[1]) / (d[0] - b[0]) * w
      return (2 * u ** 3 - 3 * u ** 2 + 1) * b[1] + (u ** 3 - 2 * u ** 2 + u) * m0 + (3 * u ** 2 - 2 * u ** 3) * c[1] + (u ** 3 - u ** 2) * m1
    })
    const ys = soften(raw.map((y) => [y, 0]), 6).map((q) => q[0]), at = (i) => ys[(i + N) % N]
    track.forEach((p, i) => { p.y = at(i); p.g = (at(i + 2) - at(i - 2)) / (4 * track.gap) })
    track.forEach((p, i) => { p.vk = (track[(i + 4) % N].g - track[(i - 4 + N) % N].g) / (8 * track.gap) })
  }

  // ---------- grip. Downforce means the faster you go, the more the car sticks ----------
  const LAT0 = 29, LAT1 = .0053       // cornering, m/s2, plus v2 part
  const BRK0 = 25, BRK1 = .0049       // braking
  const POWER = 900, TRACTION = 13, DRAG = .00112
  const G = 9.81
  // dips press the car into the road and crests lift it, so Eau Rouge grips and the top of Raidillon goes light
  const press = (vk, v) => Math.max(.82, Math.min(1.25, 1 + vk * v * v / 48))
  const latGrip = (v) => LAT0 + LAT1 * v * v
  const brakeGrip = (v) => BRK0 + BRK1 * v * v

  // ---------- racing line: slide each point sideways until the path is as straight as it can be ----------
  function racingLine() {
    let off = null
    for (const step of [12, 6, 4, 2]) {
      const n = Math.floor(N / step), idx = Array.from({ length: n }, (_, i) => i * step)
      const o = idx.map((i) => off ? off[i] : 0), room = WIDTH / 2 - 1.5
      const px = [], pz = []
      const put = (i) => { const c = track[idx[i]]; px[i] = c.x - Math.sin(c.h) * o[i]; pz[i] = c.z + Math.cos(c.h) * o[i] }
      idx.forEach((_, i) => put(i))
      for (let it = 0; it < 900; it++) for (let i = 0; i < n; i++) {
        const a = (i - 2 + n) % n, b = (i - 1 + n) % n, d = (i + 1) % n, e = (i + 2) % n, c = track[idx[i]]
        const tx = (4 * (px[b] + px[d]) - px[a] - px[e]) / 6 - px[i], tz = (4 * (pz[b] + pz[d]) - pz[a] - pz[e]) / 6 - pz[i]
        o[i] = Math.max(-room, Math.min(room, o[i] + 1.5 * (-Math.sin(c.h) * tx + Math.cos(c.h) * tz)))
        put(i)
      }
      off = track.map((_, i) => { const f = i / step, j = Math.floor(f), t = f - j; return o[j % n] * (1 - t) + o[(j + 1) % n] * t })
    }
    const pts = soften(track.map((c, i) => [c.x - Math.sin(c.h) * off[i], c.z + Math.cos(c.h) * off[i]]), 3)
    const line = shape(pts)
    // how fast each point can be taken: corner limit, then work backwards for braking, forwards for power
    const seg = pts.map((p, i) => Math.hypot(p[0] - pts[(i + 1) % N][0], p[1] - pts[(i + 1) % N][1]))
    line.forEach((p, i) => { p.k = wrap(line[(i + 2) % N].h - line[(i - 2 + N) % N].h) / (seg[i] * 4); const k = Math.abs(p.k) * 1.07 - LAT1 - track[i].vk * .6; p.v = k > 0 ? Math.min(98, Math.sqrt(LAT0 / k)) : 98 })
    for (let r = 0; r < 2; r++) {
      for (let i = N - 1; i >= 0; i--) { const q = line[(i + 1) % N]; line[i].v = Math.min(line[i].v, Math.sqrt(q.v ** 2 + 2 * seg[i] * (brakeGrip(q.v) * .78 + G * track[i].g))) }
      for (let i = 0; i < N; i++) { const q = line[(i - 1 + N) % N]; line[i].v = Math.min(line[i].v, Math.sqrt(q.v ** 2 + 2 * seg[i] * Math.max(0, Math.min(TRACTION, POWER / q.v) - DRAG * q.v ** 2 - G * track[i].g))) }
    }
    return line
  }
  const line = racingLine()

  // ---------- where is the car? ----------
  function locate(car) {
    let best = car.i, bd = Infinity
    const span = 14
    for (let o = -span; o <= span; o++) {
      const i = (car.i + o + N) % N, d = (track[i].x - car.x) ** 2 + (track[i].z - car.z) ** 2
      if (d < bd) { bd = d; best = i }
    }
    const c = track[best], dx = car.x - c.x, dz = car.z - c.z
    car.i = best
    car.off = -Math.sin(c.h) * dx + Math.cos(c.h) * dz                      // metres right of centre
    const along = Math.max(-GAP, Math.min(GAP, Math.cos(c.h) * dx + Math.sin(c.h) * dz))
    car.s = c.s + along // metres round the lap
    car.y = c.y + (track[(best + (along > 0 ? 1 : -1) + N) % N].y - c.y) * Math.abs(along) / track.gap
    car.pitch = c.g * Math.cos(car.h - c.h) // uphill is positive
  }

  function spawn(s, v = 0) {
    const i = Math.floor(((s % track.length_m) + track.length_m) % track.length_m / track.gap) % N, c = track[i]
    const car = { x: c.x, z: c.z, h: c.h, vx: Math.cos(c.h) * v, vz: Math.sin(c.h) * v, r: 0, steer: 0, gas: 0, brake: 0, i, v, slip: 0, lat: 0, heave: 0, acc: 0, hit: 0 }
    locate(car)
    return car
  }

  // ---------- one physics step. input: steer -1..1, gas 0..1, brake 0..1 ----------
  function step(car, input, dt) {
    const near = (a, b, rate) => a + Math.max(-rate * dt, Math.min(rate * dt, b - a))
    // Wheel: quick to turn in, quicker to straighten, a little calmer at speed. Analog input is followed more directly.
    const fast = Math.min(1, Math.abs(car.v) / 85), letGo = Math.abs(input.steer) < Math.abs(car.steer) || input.steer * car.steer < 0
    // Keys are all or nothing, so the wheel moves in two stages: a tap is a small correction, holding winds on full lock.
    const wind = Math.abs(car.steer) < .5 - .2 * fast ? 8.5 - 3 * fast : 4.6 - 1.8 * fast
    car.steer = near(car.steer, input.steer, input.analog ? 12 : letGo ? 10 - 2 * fast : wind)
    car.gas = near(car.gas, input.gas, 9)
    car.brake = near(car.brake, input.brake, input.brake > car.brake ? 11 : 16) // bites in under a tenth

    const cs = Math.cos(car.h), sn = Math.sin(car.h)
    let vf = car.vx * cs + car.vz * sn, vl = -car.vx * sn + car.vz * cs
    const v = Math.abs(vf), edge = Math.abs(car.off) - WIDTH / 2
    car.grass = edge > KERB + .4
    car.kerb = edge > -.9 && !car.grass
    const surface = car.grass ? .5 : 1

    // Tyres share grip: hard braking leaves less for turning, so easing off the brake helps the nose bite.
    const share = Math.sqrt(1 - .36 * car.brake ** 2)
    const lat = latGrip(v) * surface * share * press(track[car.i].vk, v)
    car.heave = track[car.i].vk * v * v
    const slip = Math.atan2(vl, Math.max(4, v))
    const kick = car.gas * Math.abs(car.steer) * Math.max(0, 1 - v / 42) // power slides out of slow corners
    const limit = Math.min(v / 5.6, lat * 1.03 / Math.max(v, 5))
    const want = car.steer * limit * (1 + .16 * kick) * (vf < 0 ? -1 : 1) + slip * 2.4 // tyres pull the nose back towards the way it's moving
    // With no steering key held, the car gently lines itself up with the road, so straights don't need constant taps.
    let settle = 0
    if (!input.analog && !input.steer && !car.grass && vf > 12) {
      const c = track[car.i], aim = wrap(c.h - car.h)
      if (Math.abs(aim) < .3) settle = (aim * 2.2 + c.k * v * .75) * (1 - Math.min(1, Math.abs(car.steer) * 2.5))
      settle = Math.max(-limit * .6, Math.min(limit * .6, settle))
    }
    car.r += (want + settle - car.r) * Math.min(1, dt * 15)
    car.h = wrap(car.h + car.r * dt)

    // sideways grip, up to the limit
    const pull = Math.max(-lat, Math.min(lat, -vl * 13)) * (1 - .1 * kick)
    vl += pull * dt

    let a = 0
    if (car.brake > .02) {
      if (vf > .6) a -= car.brake * brakeGrip(v) * (car.grass ? .4 : 1)
      else if (car.gas < .1) a -= vf > -9 ? 7 * car.brake : 0
    }
    if (car.gas > 0 && car.brake < .5) a += car.gas * (vf < 0 ? 18 : Math.min(TRACTION * (car.grass ? .55 : 1), POWER / Math.max(v, 1)))
    if (car.gas < .1 && car.brake < .1) a -= Math.sign(vf) * Math.min(v / dt * .5, 3.5 + v * .03) // engine braking
    a -= Math.sign(vf) * (DRAG * v * v + Math.abs(pull) * .035)
    if (v > .8 || car.gas > .1) a -= G * car.pitch
    if (car.grass && v > 24) a -= 9 + (v - 24) * .25
    const before = vf
    vf += a * dt
    if (car.brake > .02 && before > 0 && vf < 0) vf = 0

    const c2 = Math.cos(car.h), s2 = Math.sin(car.h)
    // velocity stays in the world frame; only the tyres above change it
    car.vx = vf * cs - vl * sn; car.vz = vf * sn + vl * cs
    car.x += car.vx * dt; car.z += car.vz * dt
    car.v = car.vx * c2 + car.vz * s2
    car.slip = slip; car.lat = pull; car.acc += (a - car.acc) * Math.min(1, dt * 12)
    locate(car)

    car.hit = 0
    if (Math.abs(car.off) > WALL) { // slide along the barrier
      const c = track[car.i], side = Math.sign(car.off), nx = -Math.sin(c.h) * side, nz = Math.cos(c.h) * side
      const out = car.vx * nx + car.vz * nz, over = Math.abs(car.off) - WALL
      car.x -= nx * over; car.z -= nz * over
      if (out > 0) {
        car.hit = out
        const keep = Math.max(.55, 1 - out * .03)
        car.vx = (car.vx - nx * out * 1.25) * keep; car.vz = (car.vz - nz * out * 1.25) * keep
      }
      car.off = side * WALL
    }
  }

  // ---------- robot driver: sets the first ghost, and lets the handling be tested ----------
  function robot(car, pace = 1) {
    const v = Math.max(car.v, 3), look = 5 + v * .24
    const p = line[(car.i + Math.round(look / track.gap)) % N]
    const ang = wrap(Math.atan2(p.z - car.z, p.x - car.x) - car.h), k = 2 * Math.sin(ang) / Math.hypot(p.x - car.x, p.z - car.z)
    const steer = Math.max(-1, Math.min(1, v * k / Math.min(v / 5.6, latGrip(v) * 1.03 / Math.max(v, 5))))
    const aim = line[(car.i + 1 + Math.round(v * .06 / track.gap)) % N].v * pace, d = aim - v
    return { steer, gas: d > -.4 ? Math.min(1, .55 + d) : 0, brake: d < -.8 ? Math.min(1, -d / 4) : 0, analog: true }
  }

  return { track, line, N, WIDTH, KERB, WALL, step, spawn, robot, wrap, length: track.length_m }
})()
