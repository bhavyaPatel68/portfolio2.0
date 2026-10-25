let car = document.getElementById("ferrari-car");
let invertCar = document.getElementById("invert-ferrari-car");
let bottomFerrariCar = document.getElementById("bottom-ferrari-car");
//performance issue
let ticking = false;
function updateCars() {
if (!car || !invertCar || !bottomFerrariCar) { ticking = false; return; } // other pages have no cars
// tracks how far website scrolled down
let scrollY = window.scrollY;
//moves the top car to the left and rotates it a bit
car.style.transform =`translateX(-${scrollY * 3}px) rotate(-${scrollY * 0.03}deg)`;
// gets position of bottom car
const bottomCarLoc = invertCar.getBoundingClientRect();
// takes height of your screen
const windowHeight = window.innerHeight;
//figures out how much should be complete depending on how much you have scrolled from 0-1
let progress = (windowHeight - bottomCarLoc.top) / (windowHeight * 2);
//make sure the value is always between 0-1 to represent how much of the animation is done
progress = Math.min(Math.max(progress, 0), 1);
// starts the car off the screen to the left
const startOffset = 2000;
// finds out where the right side of the screen is including the width of the car
const endOffset = window.innerWidth + 900;
//calculates how much the car should have its x position moved using the 0-1 progress from earlier
const xOffset = -startOffset + (startOffset + endOffset) * progress;
// turns those calculations into actual car movement
invertCar.style.transform = `translateX(${xOffset}px)`;

//same code but for the bottom one and inverted to go from right to left/middle
const maxScroll = document.body.scrollHeight - windowHeight;
let bottomCarProgress = scrollY / maxScroll;
bottomCarProgress = Math.min(Math.max(bottomCarProgress, 0), 1);
const bottomCarXOffset =4000 * (1 - bottomCarProgress);
bottomFerrariCar.style.transform = `translateX(${bottomCarXOffset}px)`;

// ready for next frame
ticking = false;
}
//performance enhances the website making sure multiple animation frames arent happening at the same time
function handleScroll() {
if (!ticking) {
requestAnimationFrame(updateCars);
ticking = true;
  }
}
// does the functions
window.addEventListener("scroll", handleScroll);
window.addEventListener("load", updateCars);

window.addEventListener("resize", handleScroll);

// ---------- theme + font size (shared by every page, one set of storage keys) ----------
const themeToggle = document.getElementById('theme-toggle')
const themeIcon = document.getElementById('theme-icon')
const fontToggle = document.getElementById('font-toggle')
const store = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} }
const load = (k) => { try { return localStorage.getItem(k) } catch (e) { return null } }

function setTheme(light) {
  document.body.classList.toggle('light-mode', light)
  themeIcon.src = light ? "assets/darkIcon.svg" : "assets/lightIcon.svg"
  themeIcon.alt = light ? "Switch to dark mode" : "Switch to light mode"
  themeToggle.setAttribute('aria-pressed', light)
  store('lightmode', light ? 'active' : 'off')
}
function setLargeFont(large) {
  document.body.classList.toggle('font-large', large)
  fontToggle.setAttribute('aria-pressed', large)
  store('largeFont', large ? 'active' : 'off')
}
setTheme(load('lightmode') === 'active')
setLargeFont(load('largeFont') === 'active')
themeToggle.addEventListener('click', () => setTheme(!document.body.classList.contains('light-mode')))
fontToggle.addEventListener('click', () => setLargeFont(!document.body.classList.contains('font-large')))

// ---------- skills cards reveal once on scroll ----------
document.documentElement.classList.add('js')
const groups = document.querySelectorAll('.stagger')
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
  }), { threshold: 0.15 })
  groups.forEach(g => io.observe(g))
} else {
  groups.forEach(g => g.classList.add('in'))
}

// ---------- contact form (EmailJS is initialised in index.html's <head>) ----------
const form = document.getElementById('contactForm')
if (form && typeof emailjs !== 'undefined') {
  const status = document.getElementById('formStatus')
  const btn = form.querySelector('button[type="submit"]')
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    btn.disabled = true
    btn.textContent = 'Sending...'
    status.className = 'form-status'
    status.textContent = ''
    emailjs.send("service_aitnooa", "template_mt7xnyo", Object.fromEntries(new FormData(form)))
      .then(() => {
        form.reset()
        status.classList.add('ok')
        status.textContent = 'Message sent. Thanks for reaching out!'
      })
      .catch((error) => {
        console.error("EmailJS error:", error)
        status.classList.add('error')
        status.textContent = (error && error.status === 429)
          ? 'Please wait a minute before sending another message.'
          : 'Something went wrong. Try again or email me directly.'
      })
      .finally(() => { btn.disabled = false; btn.textContent = 'Send' })
  })
}

// ---------- lap progress bar: fills as you scroll toward the finish line ----------
const lapBar = document.createElement('div')
lapBar.className = 'lap-bar'
lapBar.setAttribute('aria-hidden', 'true')
document.body.appendChild(lapBar)
let lapTicking = false
function updateLap() {
  const max = document.documentElement.scrollHeight - window.innerHeight
  lapBar.style.transform = `scaleX(${max > 0 ? Math.min(window.scrollY / max, 1) : 0})`
  lapTicking = false
}
function onLapScroll() {
  if (!lapTicking) { requestAnimationFrame(updateLap); lapTicking = true }
}
window.addEventListener('scroll', onLapScroll, { passive: true })
window.addEventListener('resize', onLapScroll)
updateLap()

// ---------- navbar highlights the section you're in ----------
const spyLinks = [...document.querySelectorAll('.nav-links a[href^="#"]')]
if (spyLinks.length && 'IntersectionObserver' in window) {
  const spy = new IntersectionObserver((entries) => entries.forEach(e => {
    if (e.isIntersecting) spyLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id))
  }), { rootMargin: '-45% 0px -50% 0px' })
  spyLinks.forEach(a => { const t = document.querySelector(a.getAttribute('href')); if (t) spy.observe(t) })
}

// ---------- interaction layer (ideas from Awwwards winners: preloader, text scramble, cursor, marquee) ----------
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const fineHover = matchMedia('(hover: hover) and (pointer: fine)').matches

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&'
function scramble(el, dur = 600) {
  if (reduceMotion || el._busy) return
  const final = el.dataset.text || (el.dataset.text = el.textContent)
  el._busy = true
  let start = null
  const step = (t) => {
    if (!start) start = t
    const p = Math.min((t - start) / dur, 1)
    const n = Math.floor(p * final.length)
    el.textContent = final.slice(0, n) + [...final.slice(n)].map(c => c === ' ' ? ' ' : GLYPHS[Math.random() * GLYPHS.length | 0]).join('')
    if (p < 1) requestAnimationFrame(step)
    else { el.textContent = final; el._busy = false }
  }
  requestAnimationFrame(step)
}

// name decodes the moment the start lights go out
const heroName = document.querySelector('.hero-name')
if (heroName && !reduceMotion) {
  heroName.style.opacity = 0
  setTimeout(() => { heroName.style.opacity = 1; scramble(heroName, 900) }, 2500)
}
if (fineHover) document.querySelectorAll('.project-card h3').forEach(h => h.parentElement.addEventListener('mouseenter', () => scramble(h)))

// live local time
const localTime = document.getElementById('local-time')
if (localTime) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', second: '2-digit' })
  const showTime = () => { localTime.textContent = fmt.format(new Date()) }
  showTime(); setInterval(showTime, 1000)
}

// comet cursor: one canvas draws everything, so the comet head morphs smoothly into a ring + dot over clickable things
if (fineHover && !reduceMotion) {
  const cv = document.createElement('canvas')
  cv.className = 'comet-canvas'
  cv.setAttribute('aria-hidden', 'true')
  document.body.appendChild(cv)
  const ctx = cv.getContext('2d')
  const TRAIL_MS = 500
  let pts = [], mx = 0, my = 0, hx = 0, hy = 0, k = 0, target = 0, active = false
  const sizeCanvas = () => {
    const d = window.devicePixelRatio || 1
    cv.width = innerWidth * d; cv.height = innerHeight * d
    ctx.setTransform(d, 0, 0, d, 0, 0)
  }
  sizeCanvas()
  window.addEventListener('resize', sizeCanvas)
  window.addEventListener('mousemove', (e) => {
    mx = e.clientX; my = e.clientY
    if (!active) { active = true; hx = mx; hy = my; document.documentElement.classList.add('has-comet') } // native cursor hides only once the comet is live
    target = e.target.closest('a, button, input, textarea, select, label, [role="button"]') ? 1 : 0
  })
  document.addEventListener('mouseleave', () => { active = false; pts = []; k = target = 0; document.documentElement.classList.remove('has-comet') })

  ;(function draw(now) {
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    if (active) {
      hx += (mx - hx) * 0.35; hy += (my - hy) * 0.35   // smoothed head: points arrive evenly every frame
      k += (target - k) * 0.16                          // 0 = comet, 1 = clickable ring
      const last = pts[pts.length - 1]
      if (!last || Math.hypot(hx - last.x, hy - last.y) > 0.6) pts.push({ x: hx, y: hy, t: now, w: 1 - 0.55 * k })
      pts = pts.filter(p => now - p.t < TRAIL_MS)

      const rgb = document.body.classList.contains('light-mode') ? '26,26,26' : '255,255,255'
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'
      ctx.shadowColor = `rgba(${rgb},.8)`; ctx.shadowBlur = 6

      // trail: ONE filled ribbon (no overlapping segments, so no dots), edges smoothed with curves, faded with a gradient
      const n = pts.length
      if (n > 2) {
        const L = [], R = []
        for (let i = 0; i < n; i++) {
          const p0 = pts[Math.max(i - 1, 0)], p1 = pts[Math.min(i + 1, n - 1)]
          const dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1
          const life = Math.max(1 - (now - pts[i].t) / TRAIL_MS, 0)
          const half = (0.2 + life * 2.8) * pts[i].w
          const nx = -dy / len * half, ny = dx / len * half
          L.push([pts[i].x + nx, pts[i].y + ny]); R.push([pts[i].x - nx, pts[i].y - ny])
        }
        ctx.beginPath()
        ctx.moveTo(L[0][0], L[0][1])
        for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(L[i][0], L[i][1], (L[i][0] + L[i + 1][0]) / 2, (L[i][1] + L[i + 1][1]) / 2)
        ctx.lineTo(L[n - 1][0], L[n - 1][1])
        ctx.lineTo(R[n - 1][0], R[n - 1][1])
        for (let i = n - 2; i > 0; i--) ctx.quadraticCurveTo(R[i][0], R[i][1], (R[i][0] + R[i - 1][0]) / 2, (R[i][1] + R[i - 1][1]) / 2)
        ctx.lineTo(R[0][0], R[0][1])
        ctx.closePath()
        if (Math.hypot(hx - pts[0].x, hy - pts[0].y) > 1) {
          const g = ctx.createLinearGradient(pts[0].x, pts[0].y, hx, hy)
          g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},1)`)
          ctx.fillStyle = g
          ctx.fill()
        }
      }

      // head: solid comet fades out while a ring grows in and a dot appears
      ctx.shadowBlur = 12
      ctx.fillStyle = `rgba(${rgb},${1 - k})`
      ctx.beginPath(); ctx.arc(hx, hy, 4.5 + k * 2, 0, Math.PI * 2); ctx.fill()
      if (k > 0.02) {
        ctx.shadowBlur = 0
        ctx.strokeStyle = `rgba(${rgb},${k})`; ctx.lineWidth = 2
        ctx.beginPath(); ctx.arc(hx, hy, 6 + k * 13, 0, Math.PI * 2); ctx.stroke()
        ctx.fillStyle = `rgba(${rgb},${k})`
        ctx.beginPath(); ctx.arc(hx, hy, 3 * k, 0, Math.PI * 2); ctx.fill()
      }
    }
    requestAnimationFrame(draw)
  })(performance.now())
}

// magnetic hero buttons
if (fineHover && !reduceMotion) document.querySelectorAll('.hero .red-button').forEach(b => {
  b.addEventListener('mousemove', (e) => {
    const r = b.getBoundingClientRect()
    b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.25}px, ${(e.clientY - r.top - r.height / 2) * 0.35}px)`
  })
  b.addEventListener('mouseleave', () => { b.style.transform = '' })
})

// project cards: spotlight follows the cursor, card tilts toward it
document.querySelectorAll('.project-card').forEach(c => {
  c.addEventListener('mousemove', (e) => {
    const r = c.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    c.style.setProperty('--mx', (x * 100) + '%')
    c.style.setProperty('--my', (y * 100) + '%')
    if (!reduceMotion) { c.style.setProperty('--ry', ((x - 0.5) * 5) + 'deg'); c.style.setProperty('--rx', ((0.5 - y) * 3) + 'deg') }
  })
  c.addEventListener('mouseleave', () => ['--mx', '--my', '--rx', '--ry'].forEach(p => c.style.removeProperty(p)))
})

// marquee: constant drift, plus a boost from scroll speed
const mq = document.getElementById('marquee-track')
if (mq) {
  const words = ['Forza Ferrari', 'Python', 'Java', 'Web Development', 'Evansville, IN']
  const addGroup = () => words.forEach(w => { const s = document.createElement('span'); s.textContent = w; mq.appendChild(s) })
  const fill = () => { if (!mq.children.length) addGroup(); while (mq.scrollWidth < window.innerWidth * 3) addGroup() }
  fill()
  if (document.fonts) document.fonts.ready.then(fill)
  window.addEventListener('resize', fill)
  let x = 0, lastY = window.scrollY, vel = 0
  const drift = () => {
    vel += ((window.scrollY - lastY) - vel) * 0.12
    lastY = window.scrollY
    const unit = mq.children[words.length] ? mq.children[words.length].offsetLeft - mq.children[0].offsetLeft : 1
    if (!reduceMotion) x -= 1.2 + Math.abs(vel) * 0.35
    if (x <= -unit) x += unit
    mq.style.transform = `translateX(${x}px)`
    requestAnimationFrame(drift)
  }
  requestAnimationFrame(drift)
}