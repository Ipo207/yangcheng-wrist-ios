// 轻量交互工具：HTML 转义、Toast、震动、玻璃高光跟随、底部抽屉（含拖拽关闭）
import { icon } from './icons.js'

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function haptic(ms = 8) {
  try {
    // 需要真实用户手势才会生效；避免浏览器在控制台刷 “Blocked call to navigator.vibrate”
    const ua = navigator.userActivation
    if (ua && !ua.hasBeenActive) return
    if (navigator.vibrate) navigator.vibrate(ms)
  } catch (e) {}
}

export function restartAnim(el, cls) {
  if (!el) return
  el.classList.remove(cls)
  void el.offsetWidth
  el.classList.add(cls)
}

export function shake(el) {
  if (!el) return
  restartAnim(el, 'shaking')
  setTimeout(() => el.classList.remove('shaking'), 520)
}

let toastCount = 0
export function toast(msg, opts = {}) {
  const root = document.getElementById('toast-root')
  if (!root) return
  while (root.children.length >= 3) root.firstChild.remove()
  const el = document.createElement('div')
  el.className = 'toast'
  el.innerHTML = `${opts.icon ? icon(opts.icon) : ''}<span>${esc(msg)}</span>`
  root.appendChild(el)
  requestAnimationFrame(() => el.classList.add('show'))
  const life = opts.duration || 2000
  setTimeout(() => {
    el.classList.remove('show')
    setTimeout(() => el.remove(), 400)
  }, life)
  toastCount++
}

// 手指按在玻璃上时，高光跟着触点走
let sheenEl = null
export function bindSheen() {
  document.addEventListener('pointerdown', (e) => {
    const t = e.target
    if (!t || !t.closest) return
    const g = t.closest('.glass')
    if (!g) return
    const r = g.getBoundingClientRect()
    g.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`)
    g.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`)
    g.classList.add('sheening')
    sheenEl = g
  }, { passive: true })
  const clear = () => {
    if (sheenEl) {
      sheenEl.classList.remove('sheening')
      sheenEl = null
    }
  }
  document.addEventListener('pointerup', clear, { passive: true })
  document.addEventListener('pointercancel', clear, { passive: true })
  document.addEventListener('scroll', clear, { passive: true, capture: true })
}

// ---------------------------------------------------------------- 底部玻璃抽屉
let activeSheet = null
let sheetSeq = 0

export function closeSheet(immediate = false) {
  const s = activeSheet
  if (!s) return
  activeSheet = null
  document.body.classList.remove('sheet-open')
  const tabbar = document.getElementById('tabbar')
  if (tabbar) tabbar.classList.remove('tucked')
  const sEl = s.el
  sEl.style.transition = ''
  sEl.style.transform = ''
  s.backdrop.style.opacity = ''
  const finish = () => {
    s.wrap.remove()
    if (typeof s.onClose === 'function') {
      try { s.onClose() } catch (e) {}
    }
  }
  if (immediate) {
    finish()
  } else {
    s.wrap.classList.remove('open')
    setTimeout(finish, 480)
  }
}

export function isSheetOpen() {
  return !!activeSheet
}

export function openSheet({ html, onMount, onClose, label = '', className = '' }) {
  if (activeSheet) closeSheet(true)
  const root = document.getElementById('sheet-root')
  if (!root) return null
  const id = ++sheetSeq
  const wrap = document.createElement('div')
  wrap.className = 'sheet-wrap'
  wrap.dataset.sheet = String(id)
  wrap.innerHTML =
    `<div class="sheet-backdrop"></div>` +
    `<section class="sheet ${className}" role="dialog" aria-modal="true" aria-label="${esc(label)}">` +
    `<div class="sheet-grab" data-drag><span></span></div>${html}</section>`
  root.appendChild(wrap)
  const backdrop = wrap.querySelector('.sheet-backdrop')
  const el = wrap.querySelector('.sheet')
  const api = { id, wrap, el, backdrop, onClose }
  activeSheet = api
  document.body.classList.add('sheet-open')
  const tabbar = document.getElementById('tabbar')
  if (tabbar) tabbar.classList.add('tucked')

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (activeSheet === api) wrap.classList.add('open')
    })
  })

  backdrop.addEventListener('click', () => closeSheet())

  // 拖拽把手 / 标题区下滑关闭
  let drag = null
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, a, .sheet-scroll, .sheet-station, .picker-list')) return
    const handle = e.target.closest('[data-drag]')
    if (!handle) return
    drag = { id: e.pointerId, y: e.clientY, dy: 0, t: performance.now() }
    el.style.transition = 'none'
    try { handle.setPointerCapture(e.pointerId) } catch (err) {}
    e.preventDefault()
  })
  wrap.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const dy = Math.max(0, e.clientY - drag.y)
    drag.dy = dy
    el.style.transform = `translateY(${dy}px)`
    backdrop.style.opacity = String(Math.max(0.15, 1 - dy / 420))
  })
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    // 以最后事件坐标兜底（个别环境会丢 pointermove）
    const lastY = typeof e.clientY === 'number' && e.clientY > 0 ? Math.max(0, e.clientY - drag.y) : 0
    const dy = Math.max(drag.dy, lastY)
    const dt = Math.max(1, performance.now() - drag.t)
    drag = null
    const velocity = dy / dt
    el.style.transition = ''
    if (dy > 110 || velocity > 0.55) {
      closeSheet()
    } else {
      el.style.transform = ''
      backdrop.style.opacity = ''
    }
  }
  wrap.addEventListener('pointerup', endDrag)
  wrap.addEventListener('pointercancel', endDrag)

  if (typeof onMount === 'function') {
    try { onMount(el, api) } catch (err) { console.error(err) }
  }
  return api
}

// Esc 关闭（桌面调试用）
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activeSheet) closeSheet()
})