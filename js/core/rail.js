// 羊城腕行 —— 地铁数据查询与换乘规划（纯离线）
import metro from '../data/metro.js'

const LINE_ORDER = metro.lines.map(function (l) { return l.id })

export function todayNum() {
  const d = new Date()
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()
}

// 站点是否已投入运营（带 open 日期的站点到日子自动开通）
export function isOpen(st) {
  if (st.closed) return false
  if (st.open) return parseInt(st.open.replace(/-/g, ''), 10) <= todayNum()
  return true
}

export function getLine(id) {
  for (let i = 0; i < metro.lines.length; i++) {
    if (metro.lines[i].id === id) return metro.lines[i]
  }
  return null
}

export function getRoute(id) {
  for (let i = 0; i < metro.routes.length; i++) {
    if (metro.routes[i].id === id) return metro.routes[i]
  }
  return null
}

// ---------------------------------------------------------------- 索引
let cache = null

function build() {
  if (cache) return cache
  const routeMap = {}
  const stationLines = {} // name -> { lineId: 1 }
  const stationRoutes = {} // name -> { routeId: 1 }
  const adj = {} // name -> [{ to, routeId, lineId }]

  function addStation(map, name, r) {
    if (!map[name]) map[name] = {}
    map[name][r.line] = 1
  }

  function addEdge(a, b, r) {
    if (!adj[a]) adj[a] = []
    if (!adj[b]) adj[b] = []
    adj[a].push({ to: b, routeId: r.id, lineId: r.line })
    adj[b].push({ to: a, routeId: r.id, lineId: r.line })
  }

  metro.routes.forEach(function (r) {
    routeMap[r.id] = r
    let prev = null
    let first = null
    let last = null
    r.stations.forEach(function (st) {
      if (isOpen(st)) {
        addStation(stationLines, st.name, r)
        addStation(stationRoutes, st.name, r)
        if (prev && prev !== st.name) addEdge(prev, st.name, r)
        prev = st.name
        if (!first) first = st.name
        last = st.name
      } else if (r.break) {
        // 12 号线中段开通前，西段与东段不连通
        prev = null
      }
    })
    // 环线（11 号线）：末站与首站相连
    if (r.ring && first && last && first !== last) addEdge(last, first, r)
  })

  cache = { routeMap: routeMap, stationLines: stationLines, stationRoutes: stationRoutes, adj: adj }
  return cache
}

function linesAt(name, selfLine) {
  const idx = build()
  const set = idx.stationLines[name] || {}
  const out = []
  LINE_ORDER.forEach(function (lineId) {
    if (set[lineId] && lineId !== selfLine) {
      const l = getLine(lineId)
      out.push({ id: l.id, badge: l.badge, color: l.color, fg: l.fg })
    }
  })
  return out
}

// 线路详情页：站点行（含未开通标签与换乘线）
export function routeRows(routeId) {
  const r = getRoute(routeId)
  if (!r) return []
  return r.stations.map(function (st, idx) {
    const open = isOpen(st)
    let tag = ''
    let tagType = ''
    if (!open) {
      if (st.open) {
        const p = st.open.split('-')
        tag = parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日开通'
        tagType = 'soon'
      } else {
        tag = st.note || '未开通'
        tagType = 'off'
      }
    } else if (st.note) {
      tag = st.note
      tagType = 'off'
    }
    return {
      name: st.name,
      open: open,
      tag: tag,
      tagType: tagType,
      first: idx === 0,
      last: idx === r.stations.length - 1,
      transfers: open ? linesAt(st.name, r.line) : [],
    }
  })
}

// 线路当前运营起终点（跳过尚未开通的预留站；开通后自动变成全线首末站）
export function routeTerm(routeId) {
  const r = getRoute(routeId)
  if (!r) return { from: '', to: '' }
  let from = ''
  let to = ''
  r.stations.forEach(function (st) {
    if (isOpen(st)) {
      if (!from) from = st.name
      to = st.name
    }
  })
  return { from: from || r.from || '', to: to || r.to || '' }
}

// 线路开通倒计时（12 号线中段、13 号线二期西段等带 open 日期的预留站点）
export function lineOpenInfo(routeId) {
  const r = getRoute(routeId)
  if (!r) return null
  let dateStr = ''
  r.stations.forEach(function (st) {
    if (!dateStr && st.open) dateStr = st.open
  })
  if (!dateStr) return null
  const p = dateStr.split('-')
  const target = new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10))
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((target.getTime() - today.getTime()) / 86400000)
  return {
    date: dateStr,
    label: parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日',
    open: days <= 0,
    days: days > 0 ? days : 0,
  }
}

// 12 号线中段开通倒计时
export function line12Info() {
  return lineOpenInfo('12')
}

// 13 号线二期西段开通倒计时
export function line13Info() {
  return lineOpenInfo('13')
}

// 首页统计
export function homeStats() {
  const idx = build()
  return {
    lines: metro.lines.length,
    routes: metro.routes.length,
    stations: Object.keys(idx.stationLines).length,
    updated: metro.updated,
  }
}

// 换乘规划：mode = 'tr' 换乘次数最少优先；mode = 'stops' 站数最少优先
function solvePlan(fromName, toName, mode) {
  const idx = build()
  const adj = idx.adj
  const stopsFirst = mode === 'stops'

  // 状态 = 站点 + 当前乘坐线路；两种目标分别用对应排序
  const dist = {}
  const visited = {}
  const startKey = fromName + '|'
  dist[startKey] = { name: fromName, route: '', stops: 0, tr: 0, prev: null, edge: null }
  let endKey = null

  for (;;) {
    let u = null
    let best = null
    for (const key in dist) {
      if (visited[key]) continue
      const d = dist[key]
      let better = false
      if (!best) {
        better = true
      } else if (stopsFirst) {
        better = d.stops < best.stops || (d.stops === best.stops && d.tr < best.tr)
      } else {
        better = d.tr < best.tr || (d.tr === best.tr && d.stops < best.stops)
      }
      if (better) {
        best = d
        u = key
      }
    }
    if (!u) break
    visited[u] = 1
    const cur = dist[u]
    if (cur.name === toName) {
      endKey = u
      break
    }
    const edges = adj[cur.name] || []
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i]
      const ns = cur.stops + 1
      const nt = cur.tr + (cur.route && cur.route !== e.routeId ? 1 : 0)
      const nk = e.to + '|' + e.routeId
      const old = dist[nk]
      let better = false
      if (!old) {
        better = true
      } else if (stopsFirst) {
        better = ns < old.stops || (ns === old.stops && nt < old.tr)
      } else {
        better = nt < old.tr || (nt === old.tr && ns < old.stops)
      }
      if (better) {
        dist[nk] = { name: e.to, route: e.routeId, stops: ns, tr: nt, prev: u, edge: e }
      }
    }
  }

  if (!endKey) return null

  // 回溯路径
  const steps = []
  let cur = endKey
  while (cur !== startKey) {
    const d = dist[cur]
    steps.unshift({ from: dist[d.prev].name, to: d.name, routeId: d.edge.routeId, lineId: d.edge.lineId })
    cur = d.prev
  }

  // 合并为「乘车段」
  const raw = []
  steps.forEach(function (s) {
    const last = raw[raw.length - 1]
    if (last && last.routeId === s.routeId) {
      last.to = s.to
      last.stops += 1
      last.names.push(s.to)
    } else {
      raw.push({ routeId: s.routeId, from: s.from, to: s.to, stops: 1, names: [s.from, s.to] })
    }
  })

  const legs = raw.map(function (l) {
    const r = getRoute(l.routeId)
    let via = ''
    if (l.names.length > 2) {
      via = l.names.slice(1, l.names.length - 1).join(' · ')
    }
    return {
      routeId: l.routeId,
      badge: r.badge, name: r.name, color: r.color, fg: r.fg,
      from: l.from, to: l.to, stops: l.stops, via: via,
    }
  })

  return {
    ok: true,
    legs: legs,
    totalStops: steps.length,
    transfers: legs.length - 1,
    from: fromName,
    to: toName,
  }
}

function planSig(res) {
  return res.legs.map(function (l) { return l.routeId + ':' + l.from + ':' + l.to }).join('|')
}

// 换乘规划：默认返回「换乘最少」方案，legs 带 routeId；
// 如果「站数最少」方案与它不同，会放在 alt 字段里作为备选
export function planTrip(fromName, toName) {
  if (!fromName || !toName) return { ok: false, msg: '请先选择起点和终点' }
  if (fromName === toName) return { ok: false, msg: '起点和终点相同' }
  const idx = build()
  const adj = idx.adj
  if (!adj[fromName] || !adj[toName]) {
    return { ok: false, msg: '所选站点暂未开通，无法规划' }
  }
  const main = solvePlan(fromName, toName, 'tr')
  if (!main) {
    return { ok: false, msg: '两条线路暂不连通（未开通的预留段启用后可达）' }
  }
  const alt = solvePlan(fromName, toName, 'stops')
  if (alt && planSig(alt) !== planSig(main)) {
    main.alt = alt
  }
  return main
}