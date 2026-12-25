// 羊城腕行 —— 到站倒计时（离线推算）
// 原理：手环无法联网，读取本机时间 + 公开首末班车 / 行车间隔 / 每站运行时间，
// 推算本站各方向下一班、后两班列车的到站时间。到站时刻为估算值，不是实时列车位置。
import TT from '../data/timetable.js'
import { getRoute, isOpen } from './rail.js'

const NIGHT_CUTOFF = 4 * 3600

function parseHM(s) {
  const p = String(s).split(':')
  return parseInt(p[0], 10) * 3600 + parseInt(p[1], 10) * 60
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n
}

function fmtHM(sec) {
  let s = Math.round(sec) % 86400
  if (s < 0) s += 86400
  return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor((s % 3600) / 60))
}

// 把“当前时刻”映射到运营日：凌晨 0:00–4:00 仍算前一天的运营日（末班车可能过零点）
function serviceClock(date) {
  const clock = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()
  let sec = clock
  let day = date.getDay()
  if (clock < NIGHT_CUTOFF) {
    sec += 86400
    day = (day + 6) % 7
  }
  return { sec: sec, day: day, weekday: day >= 1 && day <= 5 }
}

function pickHw(dir, weekday) {
  if (weekday && dir.hwWk) return dir.hwWk
  if (!weekday && dir.hwWe) return dir.hwWe
  return dir.hw
}

function intervalAt(hw, minuteOfDay) {
  for (let i = 0; i < hw.length; i++) {
    if (minuteOfDay >= hw[i][0] && minuteOfDay < hw[i][1]) return hw[i][2]
  }
  return hw[hw.length - 1][2]
}

function fmtHw(min) {
  const m = Math.floor(min)
  const s = Math.round((min - m) * 60)
  if (s === 0) return '约 ' + m + ' 分'
  if (m === 0) return '约 ' + s + ' 秒'
  return '约 ' + m + ' 分 ' + s + ' 秒'
}

function fmtWait(sec) {
  let s = Math.round(sec)
  if (s < 0) s = 0
  if (s === 0) return '即将到站'
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m === 0) return r + ' 秒'
  if (r === 0) return m + ' 分钟'
  return m + ' 分 ' + r + ' 秒'
}

function fmtShort(sec) {
  let s = Math.round(sec)
  if (s <= 0) return '即将到站'
  const m = Math.floor(s / 60)
  const r = s % 60
  if (m === 0) return r + ' 秒'
  if (r === 0) return m + ' 分'
  return m + ' 分 ' + r + ' 秒'
}

// 距末班等较长时间的展示：超过 1 小时用“X 小时 Y 分”
function fmtRemain(sec) {
  let s = Math.max(0, Math.round(sec))
  if (s < 3600) return fmtWait(s)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h + ' 小时 ' + m + ' 分'
}

// 找出所选站点所在的连续运营区段（12 号线中段未开通时，东西段各自独立运营）
function segmentOf(route, idx) {
  const n = route.stations.length
  let s = idx
  let e = idx
  while (s > 0 && isOpen(route.stations[s - 1])) s--
  while (e < n - 1 && isOpen(route.stations[e + 1])) e++
  if (s === 0 && e === n - 1) return null
  return { s: s, e: e }
}

// 方向元信息：labels[0] = 正向（站序递增），labels[1] = 反向（站序递减）
export function dirInfo(routeId, idx) {
  const r = getRoute(routeId)
  if (!r) return null
  const n = r.stations.length
  if (idx < 0 || idx >= n) return null
  if (r.ring) {
    return { ring: true, labels: ['内环', '外环'], open: true }
  }
  if (!isOpen(r.stations[idx])) return { labels: ['未开通', '未开通'], open: false }
  const seg = segmentOf(r, idx)
  if (seg) {
    return {
      labels: ['往 ' + r.stations[seg.e].name, '往 ' + r.stations[seg.s].name],
      open: true,
    }
  }
  return {
    labels: ['往 ' + r.stations[n - 1].name, '往 ' + r.stations[0].name],
    open: true,
  }
}

// 计算在 idx 站、dir 方向、给定时刻的到站信息
// 返回：{ ok, label, status: 'run'|'before'|'closed', waitSec, near, trainLeft, waitBig, subText, metaText, ... }
export function arrInfo(routeId, idx, dir, date) {
  const r = getRoute(routeId)
  const tt = TT.lines[routeId]
  if (!r || !tt) return { ok: false, label: '', status: 'closed', waitBig: '暂无', subText: '暂无时刻表', metaText: '', lastInfo: '', clockText: '' }
  const di = dirInfo(routeId, idx)
  const label = di && di.labels[dir] ? di.labels[dir] : ''
  if (!di || !di.open) {
    return { ok: false, label: label, status: 'closed', waitBig: '暂未开通', subText: '该站开通后才能查看', metaText: '', lastInfo: '', clockText: '' }
  }
  const n = r.stations.length
  const dkey = dir === 0 ? 'd0' : 'd1'
  let dirObj = tt[dkey]
  let firstStr = dirObj.first
  let lastStr = dirObj.last
  let offsetSec = 0
  const unitSec = (tt.unit || 2.0) * 60

  if (r.ring) {
    // 11 号线环线：内环（dir=0）从赤沙出发按站序递增；外环（dir=1）从龙潭出发按站序递减
    if (dir === 0) {
      offsetSec = idx * unitSec
    } else {
      offsetSec = ((n - 1 - idx + n) % n) * unitSec
    }
  } else {
    const seg = segmentOf(r, idx)
    if (seg) {
      if (routeId === '12') {
        // 12 号线中段未开通：按东西两段各自的首末班车推算
        if (dir === 0) {
          offsetSec = (idx - seg.s) * unitSec
          if (seg.s === 0) { firstStr = '06:00'; lastStr = '23:00' }
          else { firstStr = '06:00'; lastStr = '23:38' }
        } else {
          offsetSec = (seg.e - idx) * unitSec
          if (seg.e === 8) { firstStr = '06:00'; lastStr = '23:45' }
          else { firstStr = '06:00'; lastStr = '23:00' }
        }
        dirObj = { first: firstStr, last: lastStr, hw: dirObj.hw }
      } else {
        // 其他线路（如 13 号线二期西段开通前仅天河公园—新沙运营）：沿用时刻表首末班，偏移按当前运营区段算
        if (dir === 0) {
          offsetSec = (idx - seg.s) * unitSec
        } else {
          offsetSec = (seg.e - idx) * unitSec
        }
      }
    } else {
      offsetSec = (dir === 0 ? idx : (n - 1 - idx)) * unitSec
    }
  }

  const clk = serviceClock(date)
  const nowSec = clk.sec
  const firstAt = parseHM(firstStr) + offsetSec
  const lastAt = parseHM(lastStr) + offsetSec
  const hw = pickHw(dirObj, clk.weekday)
  const firstText = fmtHM(firstAt)
  const lastText = fmtHM(lastAt)
  // 当前时段行车间隔（分钟：用于文案；秒：用于进度条）
  const ivNowMin = intervalAt(hw, Math.floor(nowSec / 60))
  const ivNow = ivNowMin * 60

  // 非运营时间
  if (nowSec < firstAt) {
    const wait = firstAt - nowSec
    const second = firstAt + Math.round(intervalAt(hw, Math.floor(firstAt / 60)) * 60)
    let clockText = '首班 ' + firstText
    if (second <= lastAt + 20) clockText += ' · 次班约 ' + fmtHM(second)
    return {
      ok: true, label: label, status: 'before', waitSec: wait, near: wait <= 30,
      trainLeft: 0, waitLabel: '距首班车', waitBig: fmtWait(wait),
      subText: '首班 ' + firstText + ' · 末班 ' + lastText,
      metaText: '间隔' + fmtHw(intervalAt(hw, Math.floor(firstAt / 60))),
      lastInfo: '末班车 ' + lastText + ' · 还有 ' + fmtRemain(lastAt - nowSec),
      clockText: clockText,
      firstText: firstText, lastText: lastText,
    }
  }

  // 从首班车起按间隔生成班次，筛出还没开走的车
  const trains = []
  let t = firstAt
  let guard = 0
  while (t <= lastAt + 20 && guard < 600) {
    if (t >= nowSec - 15) trains.push(t)
    const iv = Math.max(20, Math.round(intervalAt(hw, Math.floor(t / 60)) * 60))
    t += iv
    guard++
  }

  if (trains.length === 0) {
    return {
      ok: true, label: label, status: 'closed', waitSec: 0, near: false,
      trainLeft: 0, waitLabel: '今日已收车', waitBig: '明早 ' + firstText,
      subText: '末班 ' + lastText + ' 已发出',
      metaText: '首班 ' + firstText + ' · 末班 ' + lastText,
      lastInfo: '今日末班车已收车',
      clockText: '',
      firstText: firstText, lastText: lastText,
    }
  }

  const next = trains[0]
  const waitSec = Math.max(0, next - nowSec)
  const near = waitSec <= 30
  const ivNext = Math.max(20, Math.round(intervalAt(hw, Math.floor(next / 60)) * 60))
  let prog = 1 - waitSec / ivNext
  if (prog < 0) prog = 0
  if (prog > 1) prog = 1
  const trainLeft = Math.round(prog * 328)

  let subText = ''
  if (trains.length >= 3) {
    subText = '后两班 ' + fmtShort(trains[1] - nowSec) + ' / ' + fmtShort(trains[2] - nowSec)
  } else if (trains.length === 2) {
    subText = '下一班之后 ' + fmtShort(trains[1] - nowSec) + '（末班）'
  } else {
    subText = '这是今日本站该方向的末班车'
  }

  let waitLabel = '下一班到站'
  let waitBig = fmtWait(waitSec)
  if (waitSec <= 5) {
    waitLabel = '列车进站中'
    waitBig = '即将到站'
  }

  let clockText = ''
  const clockParts = []
  for (let ci = 0; ci < trains.length && ci < 3; ci++) {
    clockParts.push(fmtHM(trains[ci]))
  }
  if (clockParts.length > 0) clockText = '近三班 ' + clockParts.join(' / ')

  return {
    ok: true, label: label, status: 'run', waitSec: waitSec, near: near,
    trainLeft: trainLeft, waitLabel: waitLabel, waitBig: waitBig,
    subText: subText,
    metaText: '首班 ' + firstText + ' · 末班 ' + lastText + ' · 间隔' + fmtHw(ivNowMin),
    lastInfo: lastAt - nowSec > 0 ? '距末班车 ' + fmtRemain(lastAt - nowSec) : '末班车即将发出',
    clockText: clockText,
    firstText: firstText, lastText: lastText,
  }
}

// 该线路相邻两站的平均运行分钟（用于换乘方案耗时估算）
export function lineUnit(routeId) {
  const tt = TT.lines[routeId]
  if (!tt) return 2
  return tt.unit || 2
}

// 首末班车总表用：返回某条路径的首末班与间隔范围
export function lineHours(routeId) {
  const tt = TT.lines[routeId]
  if (!tt) return null
  let min = 999
  let max = 0
  function scan(hw) {
    if (!hw) return
    for (let i = 0; i < hw.length; i++) {
      const v = hw[i][2]
      if (v < min) min = v
      if (v > max) max = v
    }
  }
  ;['d0', 'd1'].forEach(function (k) {
    const d = tt[k]
    if (!d) return
    scan(d.hw)
    scan(d.hwWk)
    scan(d.hwWe)
  })
  if (min === 999) return null
  let hwText = ''
  const rMin = Math.round(min)
  const rMax = Math.round(max)
  if (rMin === rMax) {
    hwText = '约 ' + rMin + ' 分'
  } else {
    hwText = '约 ' + rMin + '–' + rMax + ' 分'
  }
  return {
    d0First: tt.d0.first, d0Last: tt.d0.last,
    d1First: tt.d1.first, d1Last: tt.d1.last,
    hwText: hwText,
    approx: !!tt.approx,
    ring: !!tt.ring,
  }
}