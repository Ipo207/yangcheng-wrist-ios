// 线性图标（SF Symbols 风格：24 网格 / 1.8 描边 / 圆角端点）
const PATHS = {
  home: '<path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-5v6h-4A1.5 1.5 0 0 1 4 19z"/>',
  metro: '<path d="M9 4.7 12 2.3l3 2.4"/><rect x="5" y="4.7" width="14" height="13.8" rx="4"/><path d="M5 12h14M9 18.5 7.6 21M15 18.5 16.4 21"/><circle cx="9" cy="14.9" r=".9" fill="currentColor" stroke="none"/><circle cx="15" cy="14.9" r=".9" fill="currentColor" stroke="none"/>',
  plan: '<path d="M6 19V9a3 3 0 0 1 6 0v6a3 3 0 0 0 6 0V5"/><circle cx="6" cy="19" r="1.8"/><path d="m16 3-2 2 2 2"/>',
  bus: '<rect x="4" y="3.5" width="16" height="15" rx="4"/><path d="M4 11h16M7 18.5V21M17 18.5V21"/><circle cx="8.5" cy="14.6" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14.6" r=".9" fill="currentColor" stroke="none"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  chevron: '<path d="m9.5 5 7 7-7 7"/>',
  swap: '<path d="M7 4v14M3.5 7.5 7 4l3.5 3.5M17 20V6M13.5 16.5 17 20l3.5-3.5"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  starFill: '<path fill="currentColor" stroke="none" d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  spark: '<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6h.01"/>',
  arrow: '<path d="M5 12h13M13 6.5 18.5 12 13 17.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
}

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`
}