// 羊城出行 · iOS 液态玻璃版 —— 应用入口（hash 路由 + 页面渲染 + 实时倒计时）
import metro from './data/metro.js'
import { homeStats, routeTerm, getRoute, getLine, routeRows, lineOpenInfo, isOpen, planTrip } from './core/rail.js'
import { dirInfo, arrInfo, lineHours, lineUnit } from './core/schedule.js'
import { busLines, getBusLine, busUpdated } from './core/bus.js'
import * as store from './core/store.js'
import { icon } from './ui/icons.js'
import { esc, toast, bindSheen, openSheet, closeSheet, restartAnim, haptic } from './ui/fx.js'

const app = document.getElementById('app')
const tabbar = document.getElementById('tabbar')
const tabInd = document.getElementById('tabInd')

let tickFn = null
let scrollFn = null
let sheetTick = null
let depth = 0
const scrollMem = {}

// ---------------------------------------------------------------- 小工具
function pad2(n) { return n < 10 ? '0' + n : '' + n }

function fmtWait(sec) {
  let s = Math.round(sec)
  if (s <= 0) return '即将到站'
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m === 0) return r + '秒'
  if (r === 0) return m + '分钟'
  return m + '分' + r + '秒'
}

function fmtLong(sec) {
  let s = Math.max(0, Math.round(sec))
  if (s < 3600) return fmtWait(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h + '小时' + m + '分'
}

// 站点列表右侧 ETA 文案
function fmtRowWait(sec) {
  let s = Math.round(sec)
  if (s <= 5) return '即将到站'
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m === 0) return r + '秒'
  if (r === 0) return m + '分'
  return m + '分' + r + '秒'
}

function fmtRowLong(sec) {
  let s = Math.max(0, Math.round(sec))
  if (s < 3600) return fmtWait(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h + '时' + m + '分'
}

function parseHM(s) {
  const p = String(s || '0:0').split(':')
  return parseInt(p[0], 10) * 3600 + parseInt(p[1], 10) * 60
}

function dayLabel(d) {
  const wk = ['日', '一', '二', '三', '四', '五', '六']
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 · 星期' + wk[d.getDay()]
}

function daypartInfo(d) {
  const m = d.getHours() * 60 + d.getMinutes()
  if (m < 6 * 60) return { text: '凌晨 · 首班车前', cls: 'night' }
  if (m >= 23 * 60) return { text: '深夜 · 末班车时段', cls: 'warn' }
  return { text: '运营时段', cls: '' }
}

function shortStop(name) {
  const s = String(name || '').replace(/[（(].*$/, '')
  return s.length > 7 ? s.slice(0, 6) + '…' : s
}

function setTab(name) {
  const map = { home: 0, metro: 1, plan: 2, bus: 3 }
  const idx = map[name] == null ? 0 : map[name]
  if (tabInd) tabInd.style.setProperty('--tab', String(idx))
  tabbar.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === name))
}

// ---------------------------------------------------------------- 路由
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '')
  const seg = raw.split('?')
  const parts = seg[0].split('/').filter(Boolean).map((s) => {
    try { return decodeURIComponent(s) } catch (e) { return s }
  })
  const q = {}
  new URLSearchParams(seg[1] || '').forEach((v, k) => { q[k] = v })
  return { parts, q }
}

function go(hash, replace) {
  const h = '#' + String(hash).replace(/^#/, '')
  scrollMem[location.hash] = window.scrollY
  if (replace) {
    depth = 0
    location.replace(h)
    return
  }
  if (location.hash === h) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  depth++
  location.hash = h
}

function goBack() {
  haptic(6)
  if (depth > 0) {
    depth--
    history.back()
  } else {
    go('#/home', true)
  }
}

// ---------------------------------------------------------------- 通用片段
function detailNav(title, badge = '', right = '') {
  return `<nav class="detail-nav" id="detailNav">
    <button class="nav-back" data-back aria-label="返回">${icon('back')}</button>
    <div class="nav-title">${badge}<span>${esc(title)}</span></div>
    ${right || '<span class="nav-spacer"></span>'}
  </nav>`
}

function lineBadge(route, size = '') {
  return `<span class="line-badge ${size}" style="background:${route.color};color:${route.fg}">${esc(route.badge)}</span>`
}

function viewNotFound() {
  app.innerHTML = `<div class="view view-detail"><div class="view-pad">
    <div class="not-found">
      <b>页面不存在</b>
      <span>这条线路或页面可能已经调整</span>
      <button class="btn-ghost" data-go="#/home">${icon('home')} 回到首页</button>
    </div>
  </div></div>`
  return 'home'
}

// ---------------------------------------------------------------- 首页
function quickCard(i, cls, ic, title, sub, hash) {
  return `<button class="quick-card glass stagger ${cls}" style="--i:${i}" data-go="${hash}">
    <span class="quick-icon">${icon(ic)}</span>
    <span class="quick-body"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
    ${icon('chevron', 'q-arrow')}
  </button>`
}

function bannerHtml(info, lineId, title, sub, i) {
  if (!info) return ''
  const route = getRoute(lineId)
  const color = route ? route.color : '#3f7bff'
  const fg = route ? route.fg : '#fff'
  const badge = `<span class="line-badge" style="background:${color};color:${fg}">${esc(route ? route.badge : lineId)}</span>`
  if (info.open) {
    return `<button class="banner banner-open glass stagger" style="--i:${i}" data-go="#/line/${lineId}">
      ${badge}
      <span class="banner-body"><b>${esc(title)} 已开通</b><small>${esc(info.label)}起自动启用</small></span>
      <span class="banner-days">${icon('check')} 通车</span>
      ${icon('chevron', 'banner-chev')}
    </button>`
  }
  return `<button class="banner banner-soon glass stagger" style="--i:${i}" data-go="#/line/${lineId}">
    ${badge}
    <span class="banner-body"><b>${esc(title)}</b><small>${esc(sub)} · ${esc(info.label)}开通</small></span>
    <span class="banner-days">还有<em>${info.days}</em>天</span>
    ${icon('chevron', 'banner-chev')}
  </button>`
}

function favChip(f, i) {
  let badge = ''
  if (f.type === 'bus') {
    badge = `<span class="line-badge sm green">${esc(f.badge || f.id)}</span>`
  } else {
    badge = `<span class="line-badge sm" style="background:${f.color || '#3f7bff'};color:${f.fg || '#fff'}">${esc(f.badge || '')}</span>`
  }
  return `<button class="chip" data-fav="${i}">${badge}<span>${esc(f.name)}</span></button>`
}

function viewHome() {
  const stats = homeStats()
  const i12 = lineOpenInfo('12')
  const i13 = lineOpenInfo('13')
  const favs = store.getFavs()
  const recents = store.getRecents()
  const now = new Date()
  const dp = daypartInfo(now)

  app.innerHTML = `
  <div class="view view-home">
    <div class="view-pad">
      <header class="hero stagger" style="--i:0">
        <div class="hero-row">
          <div>
            <p class="kicker">${dayLabel(now)}</p>
            <h1 class="hero-title">羊城出行</h1>
          </div>
          <div class="glass clock-pill" aria-label="当前时间">
            <span id="clockHM">${pad2(now.getHours())}:${pad2(now.getMinutes())}</span><span class="clock-s" id="clockS">:${pad2(now.getSeconds())}</span>
          </div>
        </div>
        <p class="hero-sub"><span class="live-dot ${dp.cls}" id="dayDot"></span><span id="dayText">${dp.text}</span> · 广州地铁公交离线助手</p>
      </header>

      ${bannerHtml(i12, '12', '12号线中段', '7 站已预留', 1)}
      ${bannerHtml(i13, '13', '13号线二期西段', '19 站已预留', 2)}

      <section class="quick-grid">
        ${quickCard(3, 'q-blue', 'metro', '地铁线路', `${stats.lines} 条线 · 实时到站`, '#/metro')}
        ${quickCard(4, 'q-amber', 'plan', '换乘查询', '离线规划 · 分段到站', '#/plan')}
        ${quickCard(5, 'q-green', 'bus', '公交线路', `${busLines().length} 条线路 · 首末班`, '#/bus')}
        ${quickCard(6, 'q-violet', 'clock', '首末班总表', `${stats.routes} 条运行路径`, '#/hours')}
      </section>

      ${favs.length ? `<section class="panel glass stagger" style="--i:7">
        <div class="panel-head"><span>我的收藏</span><small>点一下直达</small></div>
        <div class="chips">${favs.map((f, i) => favChip(f, i)).join('')}</div>
      </section>` : ''}

      ${recents.length ? `<section class="panel glass stagger" style="--i:8">
        <div class="panel-head"><span>最近换乘</span><small>再查一次</small></div>
        <div class="chips">${recents.map((r, i) => `<button class="chip" data-recent="${i}"><span>${esc(r.from)}</span>${icon('arrow', 'chip-arrow')}<span>${esc(r.to)}</span></button>`).join('')}</div>
      </section>` : ''}

      <button class="foot-btn stagger" id="aboutBtn" style="--i:9">${icon('info')} 数据说明 · ${stats.lines} 线 ${stats.routes} 路径 ${stats.stations} 站</button>
    </div>
  </div>`

  const hmEl = document.getElementById('clockHM')
  const sEl = document.getElementById('clockS')
  const dayDot = document.getElementById('dayDot')
  const dayText = document.getElementById('dayText')
  let lastKey = ''
  tickFn = () => {
    const d = new Date()
    hmEl.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes())
    sEl.textContent = ':' + pad2(d.getSeconds())
    const key = d.getHours() + ':' + d.getMinutes()
    if (key !== lastKey) {
      lastKey = key
      const info = daypartInfo(d)
      dayText.textContent = info.text
      dayDot.className = 'live-dot ' + info.cls
      // 跨过 0 点后日期与倒计时横幅需要刷新
      const key2 = d.toDateString()
      if (tickFn.dayKey && tickFn.dayKey !== key2) render()
      tickFn.dayKey = key2
    }
  }
  tickFn.dayKey = now.toDateString()

  app.querySelectorAll('[data-fav]').forEach((el) => el.addEventListener('click', () => {
    const f = favs[Number(el.dataset.fav)]
    if (!f) return
    haptic()
    if (f.type === 'bus') go('#/bus/' + encodeURIComponent(f.id))
    else go('#/line/' + encodeURIComponent(f.id) + '?st=' + encodeURIComponent(f.name))
  }))
  app.querySelectorAll('[data-recent]').forEach((el) => el.addEventListener('click', () => {
    const r = recents[Number(el.dataset.recent)]
    if (r) { haptic(); go('#/plan?from=' + encodeURIComponent(r.from) + '&to=' + encodeURIComponent(r.to)) }
  }))
  const aboutBtn = document.getElementById('aboutBtn')
  if (aboutBtn) aboutBtn.addEventListener('click', () => { haptic(); openAboutSheet() })
  return 'home'
}

function openAboutSheet() {
  const stats = homeStats()
  openSheet({
    label: '数据说明',
    html: `<div class="about-sheet">
      <h2>数据说明</h2>
      <p class="about-sub">羊城出行 · iOS 液态玻璃版 v2.0.0</p>
      <div class="about-row"><span>数据截至</span><b>${esc(metro.updated)}（离线内置）</b></div>
      <div class="about-row"><span>覆盖范围</span><b>${stats.lines} 条地铁线 · ${stats.routes} 条运行路径 · ${stats.stations} 座已开通车站<br>${busLines().length} 条公交线路（${esc(busUpdated())}）</b></div>
      <div class="about-row"><span>到站时间</span><b class="small">根据首末班车、行车间隔与站间运行时间离线推算，不是列车实时位置；换乘步行与候车时间以现场为准。</b></div>
      <div class="about-row"><span>预留站点</span><b class="small">12 号线中段（景泰—东湖）与 13 号线二期西段（鸦岗—天河公园）已预留，12 月 30 日开通当日自动启用，换乘关系与首末班倒计时同步生效。</b></div>
      <div class="about-row"><span>关于本版</span><b class="small">为 iPhone 重新设计：液态玻璃材质、弹簧动效、站点实时到站倒计时、离线可用（PWA）。在 Safari 分享 → 添加到主屏幕即可全屏运行。</b></div>
      <div class="about-row"><span>开源地址</span><b class="small">GitHub · Ipo207/yangcheng-wrist-ios</b></div>
      <div style="padding:14px 4px 4px"><button class="btn-ghost" id="aboutClose">${icon('check')} 知道了</button></div>
    </div>`,
    onMount(el) {
      el.querySelector('#aboutClose').addEventListener('click', () => closeSheet())
    },
  })
}

// ---------------------------------------------------------------- 地铁线路列表
function routeSummary(r) {
  const rows = routeRows(r.id)
  const openCount = rows.filter((x) => x.open).length
  const term = routeTerm(r.id)
  const tags = []
  if (rows.length - openCount > 0) tags.push('reserved')
  if (r.ring) tags.push('ring')
  return {
    id: r.id, badge: r.badge, name: r.name, color: r.color, fg: r.fg,
    from: term.from, to: term.to, total: rows.length, openCount,
    reserved: rows.length - openCount, ring: !!r.ring, tags: tags.join(' '),
  }
}

function viewMetro() {
  const rows = metro.routes.map(routeSummary)
  const reservedTotal = rows.reduce((a, b) => a + b.reserved, 0)
  app.innerHTML = `
  <div class="view view-metro">
    <div class="view-pad">
      <header class="page-head stagger" style="--i:0">
        <p class="kicker">GUANGZHOU METRO</p>
        <h1 class="page-title">地铁线路</h1>
        <p class="page-sub">${metro.lines.length} 条线 · ${metro.routes.length} 条运行路径 · 已预留 ${reservedTotal} 站 · 更新 ${esc(metro.updated)}</p>
      </header>

      <div class="filter-row stagger" style="--i:1" id="metroFilter">
        <button class="f-chip on" data-filter="all">全部</button>
        <button class="f-chip" data-filter="reserved">含预留</button>
        <button class="f-chip" data-filter="ring">环线</button>
      </div>

      <div class="route-list" id="routeList">
        ${rows.map((r, i) => `<button class="route-card glass stagger" data-line="${esc(r.id)}" data-tags="${r.tags}" style="--i:${Math.min(i + 1, 12)};--c:${r.color}">
          <span class="route-aura"></span>
          <span class="line-badge lg" style="background:${r.color};color:${r.fg}">${esc(r.badge)}</span>
          <span class="route-main">
            <span class="route-name">${esc(r.name)}${r.ring ? ' <span class="pill ring" style="vertical-align:2px">环线</span>' : ''}</span>
            <span class="route-term">${esc(r.from)} → ${esc(r.to)}</span>
          </span>
          <span class="route-side">
            ${r.reserved > 0 ? `<span class="pill soon">预留 ${r.reserved} 站</span>` : ''}
            <span class="route-count">${r.openCount}/${r.total} 站</span>
          </span>
          ${icon('chevron', 'route-chev')}
        </button>`).join('')}
      </div>
      <p class="foot-note">12 号线中段 / 13 号线二期西段预留站将于 12 月 30 日开通当日自动启用（灰标 → 可点击 → 自动生成换乘关系）。</p>
    </div>
  </div>`

  const filterEl = document.getElementById('metroFilter')
  const listEl = document.getElementById('routeList')
  filterEl.querySelectorAll('.f-chip').forEach((chip) => chip.addEventListener('click', () => {
    haptic(6)
    const key = chip.dataset.filter
    filterEl.querySelectorAll('.f-chip').forEach((c) => c.classList.toggle('on', c === chip))
    listEl.querySelectorAll('.route-card').forEach((card) => {
      const tags = (card.dataset.tags || '').split(' ')
      card.classList.toggle('hidden', key !== 'all' && tags.indexOf(key) < 0)
    })
  }))
  listEl.querySelectorAll('.route-card').forEach((card) => card.addEventListener('click', () => {
    haptic()
    go('#/line/' + encodeURIComponent(card.dataset.line))
  }))
  return 'metro'
}

// ---------------------------------------------------------------- 线路详情
function stationRowHtml(r, i, total) {
  const cls = ['st-item', 'stagger']
  if (!r.open) cls.push('off')
  if (i === 0) cls.push('first')
  if (i === total - 1) cls.push('last')
  return `<li class="${cls.join(' ')}" data-idx="${i}" style="--i:${Math.min(i, 16)}">
    <span class="st-rail"><i class="st-dot"></i></span>
    <span class="st-num">${i + 1}</span>
    <span class="st-info">
      <span class="st-name">${esc(r.name)}</span>
      <span class="st-trs">${r.transfers.map((t) => `<span class="tr-badge" style="background:${t.color};color:${t.fg}">${esc(t.badge)}</span>`).join('')}${r.tag ? `<span class="pill ${r.tagType === 'soon' ? 'soon' : 'off'}">${esc(r.tag)}</span>` : ''}</span>
    </span>
    ${r.open ? `<span class="st-eta" data-eta="${i}"></span>` : ''}
  </li>`
}

function viewLine(id, q) {
  const route = getRoute(id)
  if (!route) return viewNotFound()
  const rows = routeRows(id)
  const term = routeTerm(id)
  const openCount = rows.filter((r) => r.open).length
  const reserved = rows.length - openCount
  const openInfo = lineOpenInfo(id)
  let dirIdx = parseInt(q.dir || '0', 10) === 1 ? 1 : 0
  const globalLabels = route.ring ? ['内环', '外环'] : ['往 ' + term.to, '往 ' + term.from]
  let note = route.note || ''
  if (reserved === 0 && id === '13') note = '二期西段已开通 · 全线 ' + term.from + ' ⇄ ' + term.to
  if (reserved === 0 && id === '12') note = '中段已开通 · 全线 ' + term.from + ' ⇄ ' + term.to

  app.innerHTML = `
  <div class="view view-detail view-line">
    ${detailNav(route.name, lineBadge(route, 'sm'))}
    <div class="view-pad">
      <section class="line-hero glass stagger" style="--i:0;--c:${route.color}">
        <span class="hero-aura" style="background:${route.color}"></span>
        <div class="line-hero-top">
          ${lineBadge(route, 'xl')}
          <div class="line-hero-titles">
            <h1>${esc(route.name)}</h1>
            <p>${esc(term.from)} → ${esc(term.to)}</p>
          </div>
        </div>
        <div class="line-hero-meta">
          <span class="meta-chip">共 ${rows.length} 站</span>
          <span class="meta-chip">已运营 ${openCount} 站</span>
          ${reserved > 0 ? `<span class="meta-chip soon">预留 ${reserved} 站${openInfo ? ' · ' + esc(openInfo.label) + '开通' : ''}</span>` : ''}
        </div>
        ${note ? `<p class="line-note">${icon('spark')}<span>${esc(note)}</span></p>` : ''}
      </section>

      <div class="glass-seg stagger" id="lineDir" style="--i:1;--seg:${dirIdx}" role="tablist" aria-label="方向">
        <span class="seg-thumb"></span>
        <button class="seg-btn ${dirIdx === 0 ? 'on' : ''}" data-dir="0" role="tab">${esc(globalLabels[0])}</button>
        <button class="seg-btn ${dirIdx === 1 ? 'on' : ''}" data-dir="1" role="tab">${esc(globalLabels[1])}</button>
      </div>

      <div class="section-label"><span>站点与到站时间</span><small>右侧为下一班列车到达本站的预估时间</small></div>

      <ol class="st-list" id="stationList" style="--c:${route.color}">
        ${rows.map((r, i) => stationRowHtml(r, i, rows.length)).join('')}
      </ol>
      <p class="foot-note">到站时间由首末班车、行车间隔与站间运行时间离线推算，实际以站台显示屏为准 · 点站点查看大号倒计时</p>
    </div>
  </div>`

  // ---------------- 每站右侧 ETA（移植自手环版 line.ux 的 tickEtas）
  const itemNodes = Array.from(app.querySelectorAll('.st-item'))
  const etaNodes = itemNodes.map((el) => el.querySelector('.st-eta'))
  let etaState = []
  let etaBuiltAt = 0

  function paintEtas(now) {
    const t = now.getTime()
    for (let i = 0; i < rows.length; i++) {
      const node = etaNodes[i]
      const st = etaState[i]
      if (!node || !st) continue
      let text = ''
      let cls = ''
      if (st.mode === 'static') {
        text = st.text
        cls = st.cls || ''
      } else {
        const rem = (st.due - t) / 1000
        if (st.status === 'before') {
          text = fmtRowLong(rem)
          cls = 'muted'
        } else if (rem <= 5) {
          text = '即将到站'
          cls = 'warn'
        } else {
          text = fmtRowWait(rem)
        }
      }
      if (node.textContent !== text) node.textContent = text
      const want = 'st-eta' + (cls ? ' ' + cls : '')
      if (node.className !== want) node.className = want
    }
  }

  function buildEtas(now) {
    etaBuiltAt = now.getTime()
    etaState = rows.map((row, i) => {
      if (!row.open) return null
      const info = arrInfo(id, i, dirIdx, now)
      if (!info.ok) return null
      if (info.status === 'run' || info.status === 'before') {
        return { mode: 'tick', due: now.getTime() + Math.max(0, info.waitSec) * 1000, status: info.status }
      }
      return { mode: 'static', text: '已收车', cls: 'off' }
    })
    paintEtas(now)
  }

  function tickEtas() {
    const now = new Date()
    const t = now.getTime()
    let expired = t - etaBuiltAt > 30000
    if (!expired) {
      for (let i = 0; i < etaState.length; i++) {
        const st = etaState[i]
        if (st && st.mode === 'tick' && t >= st.due) { expired = true; break }
      }
    }
    if (expired) buildEtas(now)
    else paintEtas(now)
  }

  // ---------------- 方向切换
  const dirSeg = document.getElementById('lineDir')
  function setDir(d) {
    if (d !== 0 && d !== 1) return
    if (d === dirIdx) return
    dirIdx = d
    dirSeg.style.setProperty('--seg', String(dirIdx))
    dirSeg.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('on', Number(b.dataset.dir) === dirIdx))
    haptic()
    buildEtas(new Date())
  }
  dirSeg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => setDir(Number(b.dataset.dir))))

  // ---------------- 站点点击
  itemNodes.forEach((el, i) => el.addEventListener('click', () => {
    const row = rows[i]
    if (!row.open) {
      haptic()
      toast(row.tag ? row.name + ' · ' + row.tag : row.name + ' 暂未开通')
      return
    }
    haptic(6)
    openStationSheet(i)
  }))

  // ---------------- 站点详情 Sheet
  function openStationSheet(i) {
    const row = rows[i]
    let sDir = dirIdx
    const favOn = () => store.favIndex(store.getFavs(), id, row.name) >= 0
    const di = dirInfo(id, i)
    const labels = di ? di.labels : ['—', '—']

    const html = `<div class="sheet-station">
      <header class="sheet-head" data-drag>
        <div>
          <p class="sheet-kicker">${esc(route.name)} · 第 ${i + 1} 站</p>
          <h2 class="sheet-title">${esc(row.name)}</h2>
        </div>
        <button class="fav-btn ${favOn() ? 'on' : ''}" id="stationFav" aria-label="收藏该站">${icon(favOn() ? 'starFill' : 'star')}</button>
      </header>
      <div class="glass-seg sheet-seg" id="sheetDir" style="--seg:${sDir}">
        <span class="seg-thumb"></span>
        ${[0, 1].map((d) => `<button class="seg-btn ${sDir === d ? 'on' : ''}" data-sdir="${d}">${esc(labels[d])}</button>`).join('')}
      </div>
      <div class="arrival-hero">
        <p class="arr-label" id="arrLabel">下一班到站</p>
        <div class="arr-big" id="arrBig"></div>
        <p class="arr-sub" id="arrSub"></p>
        <div class="arr-track" id="arrTrack" style="--p:0">
          <span class="arr-rail"></span>
          <span class="arr-train" id="arrTrain"></span>
          <span class="arr-end"></span>
        </div>
        <div class="arr-chips" id="arrChips"></div>
        <p class="arr-meta" id="arrMeta"></p>
        <p class="arr-last" id="arrLast"></p>
      </div>
      ${row.transfers.length ? `<div class="arr-tr"><span>换乘直达</span>${row.transfers.map((t) => `<button class="tr-chip" data-tr="${esc(t.id)}" style="background:${t.color};color:${t.fg}">${esc(t.badge)}</button>`).join('')}</div>` : ''}
    </div>`

    openSheet({
      label: row.name,
      html,
      onMount(el) {
        const bigEl = el.querySelector('#arrBig')
        const labelEl = el.querySelector('#arrLabel')
        const subEl = el.querySelector('#arrSub')
        const trackEl = el.querySelector('#arrTrack')
        const trainEl = el.querySelector('#arrTrain')
        const chipsEl = el.querySelector('#arrChips')
        const metaEl = el.querySelector('#arrMeta')
        const lastEl = el.querySelector('#arrLast')
        const favBtn = el.querySelector('#stationFav')
        const sSeg = el.querySelector('#sheetDir')
        let lastBig = ''
        let lastSec = -1

        function paint(now, force) {
          const info = arrInfo(id, i, sDir, now)
          labelEl.textContent = info.waitLabel || (info.status === 'closed' ? '今日已收车' : '下一班到站')
          let bigHtml = ''
          let bigMode = 'run'
          if (info.status === 'before') {
            bigHtml = `<span class="big-txt wait">${esc(fmtLong(info.waitSec))}</span>`
            bigMode = 'before'
          } else if (info.status === 'closed') {
            bigHtml = `<span class="big-txt wait">${esc(info.waitBig || '已收车')}</span>`
            bigMode = 'closed'
          } else if (info.waitSec <= 5) {
            bigHtml = `<span class="big-txt near">即将到站</span>`
            bigMode = 'near'
          } else {
            const s = Math.round(info.waitSec)
            const m = Math.floor(s / 60)
            const r = s % 60
            if (m > 0) bigHtml = `<span class="num">${m}</span><span class="unit">分</span><span class="num">${pad2(r)}</span><span class="unit">秒</span>`
            else bigHtml = `<span class="num">${r}</span><span class="unit">秒</span>`
          }
          const secNow = now.getSeconds()
          if (force || bigHtml !== lastBig) {
            bigEl.innerHTML = bigHtml
            if (lastBig && secNow !== lastSec && (bigMode === 'run' || bigMode === 'near' || bigMode === 'before')) restartAnim(bigEl, 'pop')
            lastBig = bigHtml
            lastSec = secNow
          } else if (secNow !== lastSec) {
            lastSec = secNow
          }

          if (subEl.textContent !== (info.subText || '')) subEl.textContent = info.subText || ''
          if (metaEl.textContent !== (info.metaText || '')) metaEl.textContent = info.metaText || ''
          if (lastEl.textContent !== (info.lastInfo || '')) lastEl.textContent = info.lastInfo || ''

          let chipsHtml = ''
          if (info.clockText) {
            const ct = info.clockText
            if (ct.indexOf('近三班 ') === 0) {
              const times = ct.slice(4).split(' / ')
              chipsHtml = `<span class="arr-chip-label">近三班</span>` + times.map((t, k) => `<span class="arr-chip ${k === 0 ? 'first' : ''}">${esc(t)}</span>`).join('')
            } else {
              chipsHtml = `<span class="arr-chip plain">${esc(ct)}</span>`
            }
          }
          if (chipsEl.dataset.h !== chipsHtml) {
            chipsEl.innerHTML = chipsHtml
            chipsEl.dataset.h = chipsHtml
          }

          const run = info.status === 'run'
          const prog = run ? Math.max(0, Math.min(1, (info.trainLeft || 0) / 328)) : 0
          trackEl.style.setProperty('--p', prog.toFixed(3))
          trainEl.classList.toggle('near', run && !!info.near)
          trainEl.classList.toggle('off', !run)
        }

        paint(new Date(), true)
        sheetTick = () => paint(new Date(), false)

        favBtn.addEventListener('click', () => {
          haptic(10)
          if (favOn()) {
            store.removeFav(id, row.name)
            favBtn.classList.remove('on')
            favBtn.innerHTML = icon('star')
            toast('已取消收藏')
          } else {
            store.toggleFav({ type: 'station', id, name: row.name, badge: route.badge, color: route.color, fg: route.fg, lineName: route.name })
            favBtn.classList.add('on')
            favBtn.innerHTML = icon('starFill')
            toast('已收藏 · 首页可直达', { icon: 'starFill' })
          }
        })

        sSeg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
          const d = Number(b.dataset.sdir)
          if (d === sDir) return
          sDir = d
          sSeg.style.setProperty('--seg', String(sDir))
          sSeg.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('on', Number(x.dataset.sdir) === sDir))
          haptic()
          paint(new Date(), true)
          setDir(sDir)
        }))

        el.querySelectorAll('[data-tr]').forEach((b) => b.addEventListener('click', () => {
          openTransfer(b.dataset.tr, row.name)
        }))
      },
      onClose() {
        sheetTick = null
      },
    })
  }

  buildEtas(new Date())
  tickFn = () => {
    tickEtas()
    if (sheetTick) sheetTick()
  }

  // 从收藏直达某站：渲染完成后自动弹出该站详情
  const entryHash = location.hash
  if (q.st) {
    const si = rows.findIndex((r) => r.open && r.name === q.st)
    if (si >= 0) {
      setTimeout(() => {
        if (location.hash !== entryHash) return
        openStationSheet(si)
      }, 420)
    }
  }
  return 'metro'
}

// 从站点 Sheet 点换乘线：跳到对应线路并自动打开同名站（3/14 号线自动区分主线与支线）
function openTransfer(lineId, stationName) {
  let rid = lineId
  let r = getRoute(rid)
  const hasStation = (rt) => !!rt && rt.stations.some((st) => isOpen(st) && st.name === stationName)
  if (!hasStation(r)) {
    const alt = getRoute(rid + 'z')
    if (hasStation(alt)) {
      rid = rid + 'z'
      r = alt
    }
  }
  haptic()
  closeSheet(true)
  go('#/line/' + encodeURIComponent(rid) + '?st=' + encodeURIComponent(stationName))
}

// ---------------------------------------------------------------- 换乘查询
let stationIdxCache = null
function stationIndex() {
  if (stationIdxCache) return stationIdxCache
  const map = new Map()
  const order = []
  metro.routes.forEach((r) => {
    r.stations.forEach((st) => {
      if (!isOpen(st)) return
      if (!map.has(st.name)) {
        const entry = { name: st.name, lines: [] }
        map.set(st.name, entry)
        order.push(entry)
      }
      const entry = map.get(st.name)
      if (!entry.lines.some((l) => l.id === r.line)) {
        entry.lines.push({ id: r.line, badge: r.badge, color: r.color, fg: r.fg, routeId: r.id })
      }
    })
  })
  stationIdxCache = { map, all: order }
  return stationIdxCache
}

function stationMeta(name) {
  if (!name) return null
  const idx = stationIndex()
  const e = idx.map.get(name)
  if (!e) return null
  const line = getLine(e.lines[0].id)
  return { name: e.name, lines: e.lines, badge: e.lines[0].badge, color: e.lines[0].color, fg: e.lines[0].fg, lineName: line ? line.name : '' }
}

function planEstimate(p) {
  let min = 0
  p.legs.forEach((l) => { min += l.stops * lineUnit(l.routeId) })
  min += p.transfers * 4
  return Math.max(1, Math.round(min))
}

function viewPlan(q) {
  let from = stationMeta(q.from) ? q.from : ''
  let to = stationMeta(q.to) ? q.to : ''
  let plan = null
  let useAlt = false

  app.innerHTML = `
  <div class="view view-plan">
    <div class="view-pad">
      <header class="page-head stagger" style="--i:0">
        <p class="kicker">TRIP PLANNER</p>
        <h1 class="page-title">换乘查询</h1>
        <p class="page-sub">纯地铁离线规划 · 同名站按站内换乘计算</p>
      </header>

      <section class="plan-form glass stagger" id="planForm" style="--i:1">
        <div class="field-row">
          <div class="field-col">
            <button class="field" id="fromField" aria-label="选择起点">
              <span class="field-dot from"></span>
              <span class="field-body"><small>起点</small><b id="fromText"></b></span>
              <span id="fromBadge"></span>
            </button>
            <span class="field-hr"></span>
            <button class="field" id="toField" aria-label="选择终点">
              <span class="field-dot to"></span>
              <span class="field-body"><small>终点</small><b id="toText"></b></span>
              <span id="toBadge"></span>
            </button>
          </div>
          <button class="swap-btn glass" id="swapBtn" aria-label="交换起终点">${icon('swap')}</button>
        </div>
        <div class="plan-recents" id="planRecents"></div>
        <button class="btn-primary" id="doPlan"><span>规划路线</span>${icon('arrow')}</button>
        <p class="err" id="planErr"></p>
      </section>

      <section class="plan-result" id="planResult"></section>
    </div>
  </div>`

  const $ = (sel) => app.querySelector(sel)
  const fromText = $('#fromText')
  const toText = $('#toText')
  const fromBadge = $('#fromBadge')
  const toBadge = $('#toBadge')

  function badgeMini(name) {
    const m = stationMeta(name)
    if (!m) return ''
    return `<span class="line-badge sm" style="background:${m.color};color:${m.fg}">${esc(m.badge)}</span>`
  }

  function paintFields() {
    fromText.textContent = from || '点击选择起点'
    fromText.classList.toggle('placeholder', !from)
    toText.textContent = to || '点击选择终点'
    toText.classList.toggle('placeholder', !to)
    fromBadge.innerHTML = from ? badgeMini(from) : ''
    toBadge.innerHTML = to ? badgeMini(to) : ''
  }

  function paintRecents() {
    const list = store.getRecents()
    const el = $('#planRecents')
    if (!list.length) { el.innerHTML = ''; return }
    el.innerHTML = list.map((r, i) => `<button class="recent-chip" data-recent="${i}">${icon('clock')}<span>${esc(r.from)} → ${esc(r.to)}</span></button>`).join('')
    el.querySelectorAll('[data-recent]').forEach((b) => b.addEventListener('click', () => {
      const r = list[Number(b.dataset.recent)]
      if (!r) return
      from = r.from
      to = r.to
      haptic()
      paintFields()
      runPlan(true)
    }))
  }

  function currentPlan() { return useAlt && plan && plan.alt ? plan.alt : plan }

  function paintLegEtas() {
    if (!plan) return
    const p = currentPlan()
    const now = new Date()
    const nodes = app.querySelectorAll('[data-leg-eta]')
    for (let i = 0; i < p.legs.length; i++) {
      const node = nodes[i]
      if (!node) continue
      const leg = p.legs[i]
      const txtEl = node.querySelector('.leg-eta-t')
      const dotEl = node.querySelector('.live-dot')
      const route = getRoute(leg.routeId)
      let text = ''
      let muted = false
      let live = false
      if (route) {
        let fi = -1
        let ti = -1
        for (let k = 0; k < route.stations.length; k++) {
          if (route.stations[k].name === leg.from) fi = k
          if (route.stations[k].name === leg.to) ti = k
        }
        if (fi >= 0 && ti >= 0 && fi !== ti) {
          let dir = ti > fi ? 0 : 1
          if (route.ring) {
            const n = route.stations.length
            const fwd = (ti - fi + n) % n
            const back = (fi - ti + n) % n
            dir = fwd <= back ? 0 : 1
          }
          const info = arrInfo(leg.routeId, fi, dir, now)
          if (info.ok && info.status === 'run') {
            live = true
            text = info.waitSec <= 5 ? '列车进站中 · 即将到站' : '下一班 ' + fmtWait(info.waitSec) + '后到站'
          } else if (info.ok && info.status === 'before') {
            muted = true
            text = '距首班车 ' + fmtWait(info.waitSec)
          } else if (info.ok) {
            muted = true
            text = '今日已收车 · 明早 ' + info.firstText + ' 首班'
          } else {
            muted = true
            text = '暂无时刻数据'
          }
        }
      }
      if (!text) { text = '到站时间以站台为准'; muted = true }
      if (txtEl && txtEl.textContent !== text) txtEl.textContent = text
      node.classList.toggle('muted', muted)
      if (dotEl) dotEl.classList.toggle('off', !live)
    }
  }

  function paintResult() {
    const box = $('#planResult')
    const form = $('#planForm')
    if (!plan) {
      box.innerHTML = ''
      form.classList.remove('hidden')
      return
    }
    form.classList.add('hidden')
    const p = currentPlan()
    const estimate = planEstimate(p)
    box.innerHTML = `
      <div class="result-head glass stagger" style="--i:0">
        <div class="pair"><span class="pair-st">${esc(p.from)}</span>${icon('arrow')}<span class="pair-st">${esc(p.to)}</span></div>
        <p class="result-sub">共 ${p.totalStops} 站 · 换乘 ${p.transfers} 次 · 约 ${estimate} 分钟</p>
        ${plan.alt ? `<div class="glass-seg alt-seg" id="altSeg" style="--seg:${useAlt ? 1 : 0}">
          <span class="seg-thumb"></span>
          <button class="seg-btn ${useAlt ? '' : 'on'}" data-alt="0">少换乘</button>
          <button class="seg-btn ${useAlt ? 'on' : ''}" data-alt="1">少站数</button>
        </div>` : ''}
      </div>
      <div class="legs">
        ${p.legs.map((l, i) => `
          ${i > 0 ? `<div class="transfer-node"><span class="tn-dot"></span><span>${esc(p.legs[i - 1].name)} 换乘 ${esc(l.name)} · 约 4 分钟</span></div>` : ''}
          <article class="leg glass stagger" style="--i:${i + 1};--c:${l.color}">
            <div class="leg-top">
              <span class="line-badge" style="background:${l.color};color:${l.fg}">${esc(l.badge)}</span>
              <b class="leg-name">${esc(l.name)}</b>
              <span class="leg-stops">${l.stops} 站</span>
            </div>
            <p class="leg-dir">${esc(l.from)} → ${esc(l.to)}</p>
            ${l.via ? `<p class="leg-via">途经 ${esc(l.via)}</p>` : ''}
            <p class="leg-eta" data-leg-eta="${i}"><span class="live-dot"></span><span class="leg-eta-t">…</span></p>
          </article>`).join('')}
      </div>
      <p class="result-tip">到站时间为离线推算，换乘步行与候车时间以现场为准</p>
      <button class="btn-ghost" id="editPlan">${icon('back')} 修改起点终点</button>
    `
    const altSeg = box.querySelector('#altSeg')
    if (altSeg) altSeg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
      const v = Number(b.dataset.alt)
      if ((v === 1) === useAlt) return
      useAlt = v === 1
      haptic()
      paintResult()
    }))
    box.querySelector('#editPlan').addEventListener('click', () => {
      haptic()
      plan = null
      useAlt = false
      paintResult()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    })
    paintLegEtas()
  }

  function runPlan(silent) {
    const errEl = $('#planErr')
    errEl.textContent = ''
    if (!from || !to) {
      errEl.textContent = '请先选择起点和终点'
      if (!silent) toast('请先选择起点和终点')
      return
    }
    const res = planTrip(from, to)
    if (!res.ok) {
      errEl.textContent = res.msg || '无法规划'
      plan = null
      paintResult()
      return
    }
    plan = res
    useAlt = false
    store.pushRecent(from, to)
    paintRecents()
    paintResult()
    haptic(6)
  }

  function pick(target) {
    haptic(6)
    openStationPicker(target, from, to, (name) => {
      if (target === 'from') from = name
      else to = name
      paintFields()
      if (from && to) runPlan(true)
    })
  }

  $('#fromField').addEventListener('click', () => pick('from'))
  $('#toField').addEventListener('click', () => pick('to'))
  $('#doPlan').addEventListener('click', () => runPlan(false))
  $('#swapBtn').addEventListener('click', () => {
    if (!from && !to) return
    const t = from
    from = to
    to = t
    haptic()
    restartAnim($('#swapBtn'), 'spin')
    paintFields()
    if (from && to) runPlan(true)
  })

  paintFields()
  paintRecents()
  tickFn = () => { if (plan) paintLegEtas() }
  if (from && to) runPlan(true)
  return 'plan'
}

// 站点选择器（底部玻璃抽屉）
function openStationPicker(target, currentFrom, currentTo, onPick) {
  const idx = stationIndex()
  const isFrom = target === 'from'
  const other = isFrom ? currentTo : currentFrom
  let lineFilter = 'all'
  let query = ''

  const html = `<div class="picker">
    <div class="picker-title"><b>${isFrom ? '选择起点' : '选择终点'}</b><small>仅列出已开通站点</small></div>
    <div class="picker-search">${icon('search')}<input id="pickSearch" type="search" placeholder="搜索站点，如 体育西路" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></div>
    <div class="picker-lines" id="pickLines">
      <button class="pl-chip on" data-line="all">全部</button>
      ${metro.routes.map((r) => `<button class="pl-chip" data-line="${esc(r.id)}"><i class="pl-dot" style="background:${r.color}"></i>${esc(r.id === '3z' ? '3支' : r.id === '14z' ? '14支' : r.badge)}</button>`).join('')}
    </div>
    <div class="picker-list" id="pickList"></div>
  </div>`

  openSheet({
    label: isFrom ? '选择起点' : '选择终点',
    html,
    onMount(el) {
      const listEl = el.querySelector('#pickList')
      const input = el.querySelector('#pickSearch')

      function itemsFor() {
        let items = []
        if (query) {
          items = idx.all.filter((s) => s.name.indexOf(query) >= 0)
        } else if (lineFilter === 'all') {
          items = idx.all
        } else {
          const r = getRoute(lineFilter)
          if (r) items = r.stations.filter(isOpen).map((st) => idx.map.get(st.name)).filter(Boolean)
        }
        if (other) items = items.filter((it) => it.name !== other)
        return items
      }

      function renderList() {
        const items = itemsFor()
        if (!items.length) {
          listEl.innerHTML = `<p class="pick-empty">没有找到匹配的站点</p>`
          return
        }
        listEl.innerHTML = items.map((it) => `<button class="pick-item" data-st="${esc(it.name)}">
          <span class="line-badge sm" style="background:${it.lines[0].color};color:${it.lines[0].fg}">${esc(it.lines[0].badge)}</span>
          <span class="pick-name">${esc(it.name)}</span>
          <span class="pick-lines">${it.lines.slice(1, 4).map((l) => `<span class="tr-badge" style="background:${l.color};color:${l.fg}">${esc(l.badge)}</span>`).join('')}</span>
          ${icon('chevron', 'pick-chev')}
        </button>`).join('')
      }

      renderList()
      listEl.scrollTop = 0

      let tmr = 0
      input.addEventListener('input', () => {
        const v = input.value || ''
        clearTimeout(tmr)
        tmr = setTimeout(() => {
          query = v.trim()
          renderList()
          listEl.scrollTop = 0
        }, 80)
      })
      input.addEventListener('search', () => {
        query = (input.value || '').trim()
        renderList()
      })

      el.querySelectorAll('.pl-chip').forEach((c) => c.addEventListener('click', () => {
        lineFilter = c.dataset.line
        query = ''
        input.value = ''
        el.querySelectorAll('.pl-chip').forEach((x) => x.classList.toggle('on', x === c))
        haptic(6)
        renderList()
        listEl.scrollTop = 0
      }))

      listEl.addEventListener('click', (e) => {
        const b = e.target.closest('.pick-item')
        if (!b) return
        haptic()
        onPick(b.dataset.st)
        closeSheet()
      })
    },
  })
}

// ---------------------------------------------------------------- 公交线路
function viewBusList() {
  const lines = busLines()
  const favs = store.getFavs()
  app.innerHTML = `
  <div class="view view-bus">
    <div class="view-pad">
      <header class="page-head stagger" style="--i:0">
        <p class="kicker">GUANGZHOU BUS</p>
        <h1 class="page-title">公交线路</h1>
        <p class="page-sub">${lines.length} 条线路 · 首末班与站点 · 数据 ${esc(busUpdated())}</p>
      </header>
      <div class="route-list">
        ${lines.map((line, i) => {
          const d = line.dirs[0]
          const loop = !!d.loop
          const fav = store.favIndex(favs, line.id, line.name) >= 0
          return `<button class="route-card glass stagger bus-route-card" data-bus="${esc(line.id)}" style="--i:${Math.min(i + 1, 10)};--c:#12a36d">
            <span class="route-aura" style="background:#12a36d"></span>
            <span class="line-badge lg green">${esc(line.id)}</span>
            <span class="route-main">
              <span class="route-name">${esc(line.name)}${fav ? ' <span class="pill" style="vertical-align:2px">已收藏</span>' : ''}</span>
              <span class="route-term">${loop ? '环线 · ' + esc(d.from) : esc(d.from) + ' → ' + esc(d.to)}</span>
            </span>
            <span class="route-side">
              <span class="pill">${line.dirs.length > 1 ? '双向' : '环线'}</span>
              <span class="route-count">${esc(d.first)}–${esc(d.last)}</span>
            </span>
            ${icon('chevron', 'route-chev')}
          </button>`
        }).join('')}
      </div>
      <p class="foot-note">公交站点与首末班为离线整理数据，发车时刻以现场为准。</p>
    </div>
  </div>`
  app.querySelectorAll('[data-bus]').forEach((el) => el.addEventListener('click', () => {
    haptic()
    go('#/bus/' + encodeURIComponent(el.dataset.bus))
  }))
  return 'bus'
}

function viewBusDetail(id) {
  const line = getBusLine(id)
  if (!line) return viewNotFound()
  const dirs = line.dirs
  let dirIdx = 0
  const GREEN = '#12a36d'
  const favOn = () => store.favIndex(store.getFavs(), line.id, line.name) >= 0

  app.innerHTML = `
  <div class="view view-detail view-busdetail">
    ${detailNav(line.name, `<span class="line-badge sm green">${esc(line.id)}</span>`, `<button class="nav-back ${favOn() ? 'on' : ''}" id="busFav" aria-label="收藏线路">${icon(favOn() ? 'starFill' : 'star')}</button>`)}
    <div class="view-pad">
      <div id="busMain"></div>
    </div>
  </div>`

  const favBtn = document.getElementById('busFav')
  favBtn.addEventListener('click', () => {
    haptic(10)
    if (favOn()) {
      store.removeFav(line.id, line.name)
      toast('已取消收藏')
    } else {
      store.toggleFav({ type: 'bus', id: line.id, name: line.name, badge: line.id, color: GREEN, fg: '#fff' })
      toast('已收藏 ' + line.name, { icon: 'starFill' })
    }
    const on = favOn()
    favBtn.classList.toggle('on', on)
    favBtn.innerHTML = icon(on ? 'starFill' : 'star')
  })

  function curDir() { return dirs[dirIdx] }

  function paintBusStatus() {
    const d = curDir()
    const now = new Date()
    const cur = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
    const first = parseHM(d.first)
    const last = parseHM(d.last)
    const dot = document.getElementById('busDot')
    const txt = document.getElementById('busStatus')
    const track = document.getElementById('busTrack')
    if (!dot || !txt) return
    let text = ''
    let cls = ''
    if (cur < first) {
      text = '未到首班 · 首车 ' + d.first + ' · 还有 ' + fmtLong(first - cur)
      cls = 'warn'
    } else if (cur <= last) {
      text = '运营中 · 末班 ' + d.last + ' · 还有 ' + fmtLong(last - cur)
      cls = ''
    } else {
      text = '今日已收车 · 明早 ' + d.first + ' 首班'
      cls = 'off'
    }
    if (txt.textContent !== text) txt.textContent = text
    const wantDot = 'live-dot' + (cls ? ' ' + cls : '')
    if (dot.className !== wantDot) dot.className = wantDot
    if (track) track.classList.toggle('off', cls === 'off')
  }

  function renderMain() {
    const d = curDir()
    const stops = d.stops
    const loop = !!d.loop
    const main = document.getElementById('busMain')
    main.innerHTML = `
      <section class="bus-hero glass stagger" style="--i:0;--c:${GREEN}">
        <span class="hero-aura"></span>
        <div class="bus-hero-top">
          <span class="line-badge xl green">${esc(line.id)}</span>
          <div>
            <h1>${esc(line.name)}</h1>
            <p>${loop ? '环线 · ' + esc(d.from) : esc(d.from) + ' → ' + esc(d.to)}</p>
          </div>
        </div>
        ${dirs.length > 1 ? `<div class="glass-seg" id="busDir" style="--seg:${dirIdx}">
          <span class="seg-thumb"></span>
          <button class="seg-btn ${dirIdx === 0 ? 'on' : ''}" data-bdir="0">去程 · 往${esc(shortStop(dirs[0].to))}</button>
          <button class="seg-btn ${dirIdx === 1 ? 'on' : ''}" data-bdir="1">回程 · 往${esc(shortStop(dirs[1].to))}</button>
        </div>` : ''}
        <div class="bus-status-row"><span class="live-dot off" id="busDot"></span><span id="busStatus">…</span></div>
        <div class="bus-track" id="busTrack"><span class="bus-vehicle">${icon('bus')}</span></div>
        <div class="bus-meta-row">
          <span>首车 ${esc(d.first)}</span>
          <span>末车 ${esc(d.last)}</span>
          <span>共 ${stops.length} 站</span>
          ${loop ? '<span>环线循环</span>' : ''}
        </div>
      </section>
      <div class="section-label"><span>站点顺序</span><small>${loop ? '环线循环运行' : '共 ' + stops.length + ' 站'}</small></div>
      <ol class="st-list bus-list" style="--c:${GREEN}">
        ${stops.map((name, i) => {
          const isFirst = i === 0
          const isLast = i === stops.length - 1
          return `<li class="st-item stagger ${isFirst ? 'first' : ''} ${isLast ? 'last' : ''}" style="--i:${Math.min(i, 16)}">
            <span class="st-rail"><i class="st-dot"></i></span>
            <span class="st-num">${i + 1}</span>
            <span class="st-info"><span class="st-name">${esc(name)}</span></span>
            ${!loop && isFirst ? '<span class="pill ring">起点站</span>' : ''}
            ${!loop && isLast ? '<span class="pill ring">终点站</span>' : ''}
          </li>`
        }).join('')}
      </ol>
      <p class="foot-note">首末班为首站发车时间，中途站顺延；发车时刻以现场为准。</p>
    `
    const seg = document.getElementById('busDir')
    if (seg) {
      seg.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => {
        const v = Number(b.dataset.bdir)
        if (v === dirIdx) return
        dirIdx = v
        haptic()
        renderMain()
      }))
    }
    paintBusStatus()
  }

  renderMain()
  tickFn = paintBusStatus
  return 'bus'
}

// ---------------------------------------------------------------- 首末班总表
function viewHours() {
  const items = metro.routes.map((r) => ({ r, term: routeTerm(r.id), hours: lineHours(r.id), rows: routeRows(r.id) })).filter((x) => x.hours)
  app.innerHTML = `
  <div class="view view-detail view-hours">
    ${detailNav('首末班总表')}
    <div class="view-pad">
      <header class="page-head stagger" style="--i:0">
        <h1 class="page-title" style="font-size:30px">首末班总表</h1>
        <p class="page-sub">首末班为首站发车时间，中途站按运行时间顺延 · 点卡片看站点</p>
      </header>
      <div class="hours-list">
        ${items.map((x, i) => {
          const r = x.r
          const h = x.hours
          const reserved = x.rows.length - x.rows.filter((row) => row.open).length
          let note = ''
          if (r.id === '13') {
            note = reserved > 0
              ? '二期西段（鸦岗—天河公园）12 月 30 日开通前，仅 ' + x.term.from + '—' + x.term.to + ' 运营'
              : '二期西段已开通，全线 鸦岗 ⇄ 新沙 贯通运营'
          } else if (r.id === '12') {
            note = reserved > 0
              ? '中段 12 月 30 日开通前，西段（' + x.term.from + '—白云文化广场）与东段（二沙岛—' + x.term.to + '）独立运营'
              : '中段已开通，全线 ' + x.term.from + ' ⇄ ' + x.term.to + ' 贯通运营'
          } else if (r.ring) {
            note = '环线运行，内环 / 外环首末班见上表'
          }
          return `<button class="hour-card glass stagger" data-hline="${esc(r.id)}" style="--i:${Math.min(i + 1, 12)};--c:${r.color}">
            <div class="hour-top">
              <span class="line-badge" style="background:${r.color};color:${r.fg}">${esc(r.badge)}</span>
              <b>${esc(r.name)}</b>
              <span class="hour-hw">间隔 ${esc(h.hwText)}</span>
              ${icon('chevron')}
            </div>
            <p class="hour-line"><em>${r.ring ? '内环' : '往 ' + esc(x.term.to)}</em><span>${esc(h.d0First)} – ${esc(h.d0Last)}</span></p>
            <p class="hour-line"><em>${r.ring ? '外环' : '往 ' + esc(x.term.from)}</em><span>${esc(h.d1First)} – ${esc(h.d1Last)}</span></p>
            ${note ? `<p class="hour-note">${esc(note)}</p>` : ''}
          </button>`
        }).join('')}
      </div>
      <p class="foot-note">数据整理截至 ${esc(metro.updated)} · 部分线路时刻为估算值（标注“约”）</p>
    </div>
  </div>`
  app.querySelectorAll('[data-hline]').forEach((el) => el.addEventListener('click', () => {
    haptic()
    go('#/line/' + encodeURIComponent(el.dataset.hline))
  }))
  return 'home'
}

// ---------------------------------------------------------------- 渲染调度
function render() {
  const { parts, q } = parseHash()
  const name = parts[0] || 'home'
  closeSheet(true)
  sheetTick = null
  tickFn = null
  scrollFn = null
  let tab = 'home'
  try {
    if (name === 'home') tab = viewHome()
    else if (name === 'metro') tab = viewMetro()
    else if (name === 'line') tab = viewLine(parts[1], q)
    else if (name === 'plan') tab = viewPlan(q)
    else if (name === 'bus') tab = parts[1] ? viewBusDetail(parts[1]) : viewBusList()
    else if (name === 'hours') tab = viewHours()
    else tab = viewNotFound()
  } catch (err) {
    console.error(err)
    tab = viewNotFound()
  }
  setTab(tab)
  const nav = document.getElementById('detailNav')
  if (nav) {
    scrollFn = () => nav.classList.toggle('scrolled', window.scrollY > 24)
    scrollFn()
  }
  const y = scrollMem[location.hash] || 0
  requestAnimationFrame(() => window.scrollTo(0, y))
}

// ---------------------------------------------------------------- 启动
function boot() {
  if (!location.hash || location.hash === '#' || location.hash === '#/') {
    try { history.replaceState(null, '', location.pathname + location.search + '#/home') } catch (e) { location.hash = '#/home' }
  }
  bindSheen()

  document.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-go],[data-back]') : null
    if (!t) return
    if (t.hasAttribute('data-back')) {
      goBack()
      return
    }
    const h = t.getAttribute('data-go')
    if (h) {
      haptic(6)
      go(h)
    }
  })

  window.addEventListener('hashchange', render)
  window.addEventListener('scroll', () => { if (scrollFn) scrollFn() }, { passive: true })
  setInterval(() => {
    if (typeof tickFn === 'function') {
      try { tickFn() } catch (e) { /* 单次异常不打断计时器 */ }
    }
  }, 1000)

  // 从后台 / 锁屏回来时立刻校准一次倒计时
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && typeof tickFn === 'function') {
      try { tickFn() } catch (e) {}
    }
  })

  render()

  // 启动画面：每个会话只展示一次，可点击跳过
  const splash = document.getElementById('splash')
  if (splash) {
    let shown = false
    try { shown = sessionStorage.getItem('ycwx_splash') === '1' } catch (e) {}
    if (shown) {
      splash.classList.add('gone')
    } else {
      try { sessionStorage.setItem('ycwx_splash', '1') } catch (e) {}
      const hide = () => splash.classList.add('gone')
      setTimeout(hide, 1000)
      splash.addEventListener('click', hide)
      setTimeout(() => { splash.style.display = 'none' }, 2200)
    }
  }

  // PWA Service Worker（仅 https / localhost 生效）
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {})
    })
  }
}

boot()