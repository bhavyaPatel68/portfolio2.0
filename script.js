// Shared by every page: preferences, menu, tyres, reaction test, clock and contact form.
// The circuit and car live in track.js.
const root = document.documentElement
const $ = (id) => document.getElementById(id)
const store = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} }
const load = (k) => { try { return localStorage.getItem(k) } catch (e) { return null } }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- night race + larger text ----------
const themeToggle = $('theme-toggle')
const fontToggle = $('font-toggle')
function syncToggles() {
  themeToggle.setAttribute('aria-pressed', root.classList.contains('night'))
  fontToggle.setAttribute('aria-pressed', root.classList.contains('large'))
}
themeToggle.addEventListener('click', () => {
  store('race', root.classList.toggle('night') ? 'night' : 'day')
  syncToggles()
})
fontToggle.addEventListener('click', () => {
  store('largeFont', root.classList.toggle('large') ? 'active' : 'off')
  syncToggles()
})
syncToggles()

// ---------- menu on small screens ----------
const menu = $('menu')
const menuBtn = $('menu-btn')
function setMenu(open) {
  menu.classList.toggle('open', open)
  menuBtn.setAttribute('aria-expanded', open)
  menuBtn.textContent = open ? 'Close' : 'Menu'
}
menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')))
menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false) })
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); menuBtn.focus() }
})

// highlight the section you're in
const spyLinks = [...menu.querySelectorAll('a[href^="#"]')]
const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
  const link = spyLinks.find((a) => a.hash === '#' + e.target.id)
  link.classList.toggle('active', e.isIntersecting)
}), { rootMargin: '-45% 0px -50% 0px' })
spyLinks.forEach((a) => spy.observe(document.querySelector(a.hash)))

// ---------- skills: each one is a tyre, colour-banded like the real compounds ----------
document.querySelectorAll('.tyre').forEach((el, i) => {
  const { word, band } = el.dataset
  const spokes = Array.from({ length: 10 }, (_, n) =>
    `<path d="M193 172 186 92q14-5 28 0l-7 80z" fill="#3d3e45" transform="rotate(${n * 36} 200 200)"/>
     <path d="M193 172 186 92q3-1.500 6-2l5 82z" fill="#6a6b74" transform="rotate(${n * 36} 200 200)"/>`).join('')
  const nuts = Array.from({ length: 5 }, (_, n) => `<circle cx="200" cy="181" r="2.500" fill="#0d0d0f" transform="rotate(${n * 72} 200 200)"/>`).join('')
  el.innerHTML = `
  <svg viewBox="0 0 400 400" aria-hidden="true">
    <defs>
      <path id="arc${i}" d="M200 200m-143 0a143 143 0 1 1 286 0a143 143 0 1 1-286 0"/>
      <linearGradient id="rub${i}" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="#3a3b41"/><stop offset=".55" stop-color="#1b1b1f"/><stop offset="1" stop-color="#101013"/></linearGradient>
    </defs>
    <ellipse cx="212" cy="396" rx="150" ry="9" fill="#000" opacity=".28"/>
    <circle cx="200" cy="200" r="198" fill="#0a0a0c"/>
    <circle cx="200" cy="200" r="190" fill="url(#rub${i})"/>
    <circle cx="200" cy="200" r="184" fill="none" stroke="#000" stroke-width="2" opacity=".6"/>
    <g class="spin">
      <g fill="none" stroke="${band}" stroke-width="9">
        <path d="M344.3 102.7A174 174 0 0 1 344.3 297.3M55.7 297.3A174 174 0 0 1 55.7 102.7"/>
      </g>
      <text fill="${band}" font-size="44" textLength="${word.length * 38}" lengthAdjust="spacingAndGlyphs"><textPath href="#arc${i}" startOffset="${25 - word.length * 38 / 898 * 50}%">${word}</textPath></text>
      <text fill="${band}" font-size="44" textLength="${word.length * 38}" lengthAdjust="spacingAndGlyphs"><textPath href="#arc${i}" startOffset="${75 - word.length * 38 / 898 * 50}%">${word}</textPath></text>
      <circle cx="200" cy="200" r="124" fill="#0a0a0c"/>
      <circle cx="200" cy="200" r="117" fill="#17171b" stroke="#8d8e97" stroke-width="3"/>
      ${spokes}
      <circle cx="200" cy="200" r="32" fill="#24252a" stroke="#6a6b74" stroke-width="2"/>${nuts}
      <circle cx="200" cy="200" r="13" fill="#d5001c"/><circle cx="200" cy="200" r="6" fill="#0d0d0f"/>
    </g>
  </svg>`
})

// ---------- start lights: play once on load, then they're a reaction test ----------
const gantry = $('gantry')
if (gantry) {
  const pods = [...gantry.querySelectorAll('i')]
  const label = $('gantry-label')
  const msg = $('gantry-msg')
  // [slower than this gets the next line down, what to say]
  const VERDICTS = [
    [.2, 'Wow, F1 driver quick!'],
    [.25, "Well done, you're quick!"],
    [.3, 'Nice, a solid start!'],
    [.4, 'Not bad, warm those tyres!'],
    [.6, 'Bit of wheelspin there!'],
    [1, 'Were you on the radio?'],
    [Infinity, 'Enjoying the view?']
  ]
  let state = 'idle', timers = [], outAt = 0, lastPress = 0
  const lit = (n) => pods.forEach((p, i) => p.classList.toggle('on', i < n))
  const later = (fn, ms) => timers.push(setTimeout(fn, ms))
  const stop = () => { timers.forEach(clearTimeout); timers = [] }

  function countdown(step, hold, out) {
    lit(0)
    for (let i = 1; i <= 5; i++) later(() => lit(i), step * i)
    later(() => requestAnimationFrame(() => { lit(0); out() }), step * 5 + hold)
  }
  function press() {
    lastPress = performance.now()
    if (state === 'arming') {
      stop(); lit(0); state = 'idle'
      label.textContent = 'Try again'
      msg.textContent = 'Jump start. Wait for all five to go out.'
    } else if (state === 'go') {
      const s = (lastPress - outAt) / 1000
      const guessed = s < .1 // faster than anyone can really react, so it doesn't count as a best
      const best = Math.min(guessed ? Infinity : s, +load('reaction') || Infinity)
      if (best < Infinity) store('reaction', best)
      state = 'idle'
      label.textContent = best < Infinity ? `Try again (best ${best.toFixed(3)} s)` : 'Try again'
      msg.textContent = `${s.toFixed(3)} s. ${guessed ? 'Lucky guess? Go again!' : VERDICTS.find(([max]) => s < max)[1]}`
    } else {
      stop(); state = 'arming'
      label.textContent = 'Press when the lights go out'
      msg.textContent = 'Wait for it.'
      countdown(700, 700 + Math.random() * 2300, () => { outAt = performance.now(); state = 'go' })
    }
  }
  // react on press, not release, so the time is fair. Plain click covers assistive tech.
  gantry.addEventListener('pointerdown', (e) => { if (e.button === 0) press() })
  gantry.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press() }
  })
  gantry.addEventListener('click', (e) => { if (e.detail === 0 && performance.now() - lastPress > 600) press() })

  if (!calm && scrollY < 50) {
    msg.textContent = ''
    countdown(420, 700, () => { msg.textContent = "It's lights out. Scroll to drive." })
  }
}

// ---------- Evansville time ----------
const localTime = $('local-time')
if (localTime) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' })
  const tick = () => { localTime.textContent = fmt.format(new Date()) }
  tick(); setInterval(tick, 5000)
}

// ---------- contact form (EmailJS) ----------
const form = $('contactForm')
if (form && window.emailjs) {
  emailjs.init({ publicKey: 'oihFrGir6DXIRAf3v', limitRate: { id: 'app', throttle: 60000 } })
  const status = $('formStatus')
  const btn = form.querySelector('button')
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    btn.disabled = true
    btn.textContent = 'Sending...'
    status.className = 'form-status'
    status.textContent = ''
    emailjs.send('service_aitnooa', 'template_mt7xnyo', Object.fromEntries(new FormData(form)))
      .then(() => {
        form.reset()
        status.textContent = 'Message sent. Thanks for reaching out!'
      })
      .catch((error) => {
        console.error('EmailJS error:', error)
        status.classList.add('error')
        status.textContent = error && error.status === 429
          ? 'Please wait a minute before sending another message.'
          : "Your message didn't send. Try again, or email me at bp534532@gmail.com."
      })
      .finally(() => { btn.disabled = false; btn.textContent = 'Send message' })
  })
}
