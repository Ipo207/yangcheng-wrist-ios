// 本地持久化：收藏（地铁站 / 公交线）与最近换乘记录
// 手环版基于 Vela @system.storage，这里改为浏览器 localStorage（键名与手环版保持一致，方便数据迁移）
const FAV_KEY = 'ycwx_favs_v1'
const RECENT_KEY = 'ycwx_recent_v1'
const MAX_FAVS = 8
const MAX_RECENTS = 5

function read(key) {
  try {
    const raw = localStorage.getItem(key)
    const val = JSON.parse(raw || '[]')
    return Array.isArray(val) ? val : []
  } catch (e) {
    return []
  }
}

function write(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val))
  } catch (e) {
    // 隐私模式 / 配额满：静默失败，不影响当次使用
  }
}

export function getFavs() {
  const list = read(FAV_KEY)
  for (let i = 0; i < list.length; i++) {
    if (list[i] && !list[i].type) list[i].type = 'station'
  }
  return list
}

export function favIndex(list, id, name) {
  let idx = -1
  for (let i = 0; i < list.length; i++) {
    const f = list[i]
    if (f && f.id === id && f.name === name) { idx = i; break }
  }
  return idx
}

export function toggleFav(entry) {
  const list = getFavs()
  const idx = favIndex(list, entry.id, entry.name)
  let added = false
  if (idx >= 0) {
    list.splice(idx, 1)
  } else {
    list.push(entry)
    added = true
    while (list.length > MAX_FAVS) list.shift()
  }
  write(FAV_KEY, list)
  return { added, list }
}

export function removeFav(id, name) {
  const list = getFavs()
  const idx = favIndex(list, id, name)
  if (idx >= 0) list.splice(idx, 1)
  write(FAV_KEY, list)
  return list
}

export function getRecents() {
  return read(RECENT_KEY).filter((x) => x && x.from && x.to)
}

export function pushRecent(from, to) {
  let list = getRecents().filter((x) => !(x.from === from && x.to === to))
  list.unshift({ from, to, ts: Date.now() })
  if (list.length > MAX_RECENTS) list.length = MAX_RECENTS
  write(RECENT_KEY, list)
  return list
}