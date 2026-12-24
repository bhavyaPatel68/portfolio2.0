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

  // graphics: the player's choice, or a guess from the graphics card the first time
  const LEVELS = ['low', 'medium', 'high', 'ultra']
  function guessLevel(gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info'), gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    if (/swiftshader|llvmpipe|basic render|intel.*\b(hd|gma)\b|mali-[4t]|adreno.*\b[345]\d\d\b/i.test(gpu) || (navigator.deviceMemory || 8) <= 2) return 'low'
    if (body.classList.contains('is-touch') || /intel|mali|adreno|powervr/i.test(gpu) || (navigator.hardwareConcurrency || 8) <= 4) return 'medium'
    return 'high'
  }

  let T, renderer, world, level
  try {
    T = await import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js')
    renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' })
    level = read('hotlap-graphics')
    if (!LEVELS.includes(level)) level = guessLevel(renderer.getContext())
    const { build } = await import(level === 'low' ? './world-low.js' : './world-real.js')
    world = await build({ T, renderer, Spa, touch: body.classList.contains('is-touch'), high: level === 'high' || level === 'ultra', ultra: level === 'ultra' })
  } catch (e) {
    console.error(e)
    $('go').textContent = "Can't start"
    $('menu-sub').textContent = T ? "This browser can't show 3D graphics, so the game can't run here." : "The 3D graphics didn't load. Check your connection and refresh."
    return
  }

  const { scene, camera, sun, carMesh, ghostMesh, canvasTex } = world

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
  function puff(car, dusty, thin = 1) {
    const p = puffs[puffN++ % puffs.length], c = Math.cos(car.h), s = Math.sin(car.h), o = Math.random() < .5 ? -.95 : .95
    p.position.set(car.x - c * 2 - s * o, car.y + .5, car.z - s * 2 + c * o); p.life = 1; p.thin = thin; p.visible = true
    p.material.color.set(dusty ? 0xb7a67c : 0xffffff)
  }

  const AHEAD = 74, lnPos = new Float32Array(AHEAD * 6), lnCol = new Float32Array(AHEAD * 6), lnGeo = new T.BufferGeometry()
  lnGeo.setAttribute('position', new T.BufferAttribute(lnPos, 3)); lnGeo.setAttribute('color', new T.BufferAttribute(lnCol, 3))
  lnGeo.setIndex(Array.from({ length: AHEAD - 1 }, (_, i) => [i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3]).flat())
  const guide = new T.Mesh(lnGeo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .8, depthWrite: false, toneMapped: false, side: T.DoubleSide })); guide.frustumCulled = false; scene.add(guide)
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
  const CAMS = ['chase', 'close', 'onboard', 'overhead']
  const opts = Object.assign({ cam: 'chase', line: true, ghost: true, sound: false }, read('hotlap-options'))
  if (!CAMS.includes(opts.cam)) opts.cam = 'chase'
  if (opts.top) opts.cam = 'overhead' // saved by an older version
  delete opts.top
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
    else if (e.code === 'KeyC') toggle('cam')
    else if (e.code === 'KeyL') toggle('line')
    else if (e.code === 'KeyG') toggle('ghost')
    else if (e.code === 'KeyM') toggle('sound')
  })
  addEventListener('keyup', (e) => { if (KEY[e.code]) keys[KEY[e.code]] = false })
  const letGo = () => { for (const k in keys) keys[k] = false; braking = false; thumb.v = 0; thumb.id = null; $('knob').style.display = 'none'; $('brake').classList.remove('on') }
  addEventListener('blur', letGo)

  // drag the picture to look around the car. Let go and it drifts back.
  const view = $('view'), swing = { id: null, x: 0, y: 0, yaw: 0, up: 0, idle: 0, at: 0 }
  view.addEventListener('pointerdown', (e) => {
    if (swing.id !== null || e.button) return
    swing.id = e.pointerId; swing.x = e.clientX; swing.y = e.clientY; view.classList.add('held'); try { view.setPointerCapture(e.pointerId) } catch (x) {}
  })
  view.addEventListener('pointermove', (e) => {
    if (e.pointerId !== swing.id) return
    swing.yaw = wrap(swing.yaw - (e.clientX - swing.x) * .0055); swing.up = clamp(swing.up + (e.clientY - swing.y) * .004, -1.3, 1.3)
    swing.x = e.clientX; swing.y = e.clientY
  })
  const unhold = (e) => { if (e.pointerId === swing.id) { swing.id = null; swing.idle = 0; view.classList.remove('held') } }
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) view.addEventListener(t, unhold)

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
  const LABEL = { cam: (v) => `Camera: ${v}`, line: (v) => `Racing line: ${v ? 'on' : 'off'}`, ghost: (v) => `Ghost: ${v ? 'on' : 'off'}`, sound: (v) => `Sound: ${v ? 'on' : 'off'}` }
  const BTN = { cam: $('o-cam'), line: $('o-line'), ghost: $('o-ghost'), sound: $('o-sound') }
  function showOpts() { for (const k in BTN) { BTN[k].textContent = LABEL[k](opts[k]); if (k !== 'cam') BTN[k].setAttribute('aria-pressed', opts[k]) } }
  function toggle(k) {
    opts[k] = k === 'cam' ? CAMS[(CAMS.indexOf(opts.cam) + 1) % CAMS.length] : !opts[k]; save('hotlap-options', opts); showOpts()
    if (mode === 'race') note(LABEL[k](opts[k]), '', 1000)
    if (k === 'sound' && opts.sound) wakeAudio()
  }
  const wakeAudio = () => { if (!audio) initAudio(); audio.ac.resume() }
  for (const k in BTN) BTN[k].addEventListener('click', () => toggle(k))

  $('o-gfx').value = level
  $('o-gfx').addEventListener('change', (e) => {
    if (e.target.value === 'ultra' && opts.cam === 'chase') { opts.cam = 'close'; save('hotlap-options', opts) } // Ultra looks its best from low down
    save('hotlap-graphics', e.target.value); location.reload()
  }) // the whole world is rebuilt

  function start(fresh) {
    mode = 'race'; demo = false; letGo(); body.classList.remove('in-menu'); document.activeElement.blur()
    if (opts.sound) wakeAudio()
    if (fresh) { reset(); note('Flying lap: clock starts at the line', '', 2200) }
  }
  function pause() {
    mode = 'pause'; letGo(); body.classList.add('in-menu')
    $('menu-title').textContent = 'Paused'; $('menu-sub').textContent = 'The clock is stopped too.'
    $('go').textContent = 'Carry on'; $('restart').hidden = false; $('gfx-tip').hidden = false; showBest(); $('go').focus()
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
  let wasTop = null, hill = 0, dip = 0, camYaw = 0, back = 13, shake = 0, last = 0, acc = 0, hudAt = 0
  const look = new T.Vector3()

  // if frames come too slowly, draw fewer pixels. If that doesn't help, pixels weren't the problem, so go back a step.
  const SHARP = [1, .8, .64, .5]
  let sharp = 1, rung = 0, times = [], slowest = 0, settled = false
  function watchSpeed(ms) {
    if (settled || ms > 1000 || document.hidden) return
    times.push(ms)
    if (times.length < 40) return
    const mid = times.sort((a, b) => a - b)[20]; times = []
    if (rung && slowest && mid > slowest * .93) { rung--; settled = true }
    else if (mid > 20 && rung < SHARP.length - 1) { slowest = mid; rung++ }
    else { slowest = 0; return }
    sharp = SHARP[rung]; size(); times = []
  }
  function size() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, world.maxScale) * sharp); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
  addEventListener('resize', size)

  function pose(mesh, x, y, z, h, pitch) { mesh.position.set(x, y, z); mesh.rotation.set(0, -h, Math.atan(pitch), 'YZX') }

  const arm = new T.Vector3(), pivot = new T.Vector3()
  function lookRound(x, y, z, cam) {
    const now = performance.now(), dt = Math.min(.1, (now - swing.at) / 1000); swing.at = now
    if (swing.id === null && mode !== 'pause') { // when paused the view stays where you put it
      swing.idle += dt
      if (swing.idle > .9) { const k = Math.exp(-dt * 3.2); swing.yaw *= k; swing.up *= k; if (Math.abs(swing.yaw) + Math.abs(swing.up) < .002) swing.yaw = swing.up = 0 }
    }
    if (!swing.yaw && !swing.up) return
    if (cam === 'onboard') { // turn the driver's head instead
      arm.copy(look).sub(camera.position); const r = arm.length(), yaw = Math.atan2(arm.z, arm.x) + swing.yaw, up = clamp(Math.asin(arm.y / r) - swing.up, -.7, .9)
      look.set(Math.cos(yaw) * Math.cos(up), Math.sin(up), Math.sin(yaw) * Math.cos(up)).multiplyScalar(r).add(camera.position); return
    }
    pivot.set(x, y + .8, z); arm.copy(camera.position).sub(pivot)
    const r = arm.length(), was = Math.asin(arm.y / r), up = clamp(was + swing.up, cam === 'overhead' ? Math.min(was, .7) : Math.min(was, .03), 1.45), yaw = Math.atan2(arm.z, arm.x) + swing.yaw
    swing.up = clamp(swing.up, up - was - .02, up - was + .02) // don't wind up past the ends
    camera.position.set(Math.cos(yaw) * Math.cos(up), Math.sin(up), Math.sin(yaw) * Math.cos(up)).multiplyScalar(r).add(pivot)
    let near = 1e9, ground = y; for (let o = -8; o <= 8; o++) { const p = track[(car.i + o + N) % N], d = (p.x - camera.position.x) ** 2 + (p.z - camera.position.z) ** 2; if (d < near) { near = d; ground = p.y } }
    camera.position.y = Math.max(camera.position.y, ground + .55) // never under the road on a hill
    const m = Math.min(1, (Math.abs(swing.yaw) + Math.abs(swing.up)) / .6); look.lerp(pivot, m * m * (3 - 2 * m))
  }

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
      if (world.ultra && v > 30 && !car.grass && Math.random() < dt * v * .45) puff(car, false, .3) // spray off the damp road
      for (const p of puffs) if (p.life > 0) { p.life -= dt * 1.5; p.visible = p.life > 0; p.material.opacity = Math.max(0, p.life) * .38 * p.thin; const k = 1.4 + (1 - p.life) * 4; p.scale.set(k, k, 1); p.position.y += dt * 1.2 }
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
    const top = opts.cam === 'overhead', cam = demo && !top ? 'demo' : opts.cam
    if (demo && !top) { camera.position.set(x - c * 17 + s * 7, y + 10 - hill * 17, z - s * 17 - c * 7); look.set(x + c * 8, y + hill * 8, z + s * 8) }
    else if (top) { const up = (62 + v * .55) * tall, f = 16 + v * .34; camera.position.set(x + c * (f - 9), y + up, z + s * (f - 9)); look.set(x + c * f, y, z + s * f) }
    else {
      const b = back * tall, f = 15 + v * .06, up = (8.6 + v * .022) * tall - dip
      camera.position.set(x - c * b + jx, y + up - hill * b * .5 + jy, z - s * b + jx); look.set(x + c * f, y + .6 + hill * f * .5, z + s * f)
    }
    if (cam === 'close') {
      const b = (back - 5.6) * tall
      camera.position.set(x - c * b + jx * .6, y + 2.75 * tall - hill * b * .85 - dip * .5 + jy * .6, z - s * b + jx * .6); look.set(x + c * 16, y + 1 + hill * 16 * .85, z + s * 16)
    } else if (cam === 'onboard') { // the camera pod above the driver's head
      const ch = Math.cos(h), sh = Math.sin(h)
      camera.position.set(x - ch * .62 + jx * .25, y + 1.5 - pitch * .62 + jy * .25, z - sh * .62 + jx * .25); look.set(x + ch * 26, y + .35 + pitch * 26, z + sh * 26)
    }
    lookRound(x, y, z, cam)
    camera.lookAt(look)
    const wide = innerWidth > 900 && demo // keep the car clear of the menu panel
    camera.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * .19 : 0, 0, innerWidth, innerHeight)
    const fov = (top ? 50 : cam === 'onboard' ? 66 : 54 + v * .13) , close = cam === 'onboard' ? .25 : 1
    if (Math.abs(camera.fov - fov) > .05 || camera.near !== close) { camera.fov = fov; camera.near = close; camera.updateProjectionMatrix() }
    if (world.update) world.update(car, x, y, z, h, dt)
    else { sun.target.position.set(x, y, z); sun.position.set(x + world.sunAt[0], y + world.sunAt[1], z + world.sunAt[2]) }
    if (world.near) { world.near(car.i, top); if (top !== wasTop) world.overhead(wasTop = top) }
    if (world.render) world.render(camera, carMesh, dt)
    else renderer.render(scene, camera)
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
    watchSpeed(now - last)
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
