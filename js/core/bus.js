// 羊城腕行 —— 公交数据访问
import busData from '../data/bus.js'

export function busLines() {
  return busData.lines
}

export function getBusLine(id) {
  for (let i = 0; i < busData.lines.length; i++) {
    if (busData.lines[i].id === id) return busData.lines[i]
  }
  return null
}

export function busUpdated() {
  return busData.updated
}