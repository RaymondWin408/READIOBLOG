import { tidalShallows } from './tidal-shallows'
import type { SiteConfig } from './types'

const byId = new Map<string, SiteConfig>()
let ordered: SiteConfig[] = []
let currentId = ''

function rebuild() {
  ordered = Array.from(byId.values())
  if (!currentId && ordered.length) currentId = ordered[0].id
}

export function registerSite(site: SiteConfig): void {
  // allowedSpecies 省略表示「全部物种」，显式给了就必须非空
  if (site.allowedSpecies && !site.allowedSpecies.length) {
    throw new Error(`[site] '${site.id}' 的 allowedSpecies 为空`)
  }
  byId.set(site.id, site)
  rebuild()
}

/** 注册顺序的缓存数组本体，遍历直接用它（不要 push/sort） */
export function getAllSites(): SiteConfig[] {
  return ordered
}

export function getSite(id: string): SiteConfig | null {
  return byId.get(id) ?? null
}

export function getCurrentSiteId(): string {
  return currentId
}

export function setCurrentSiteId(id: string): void {
  if (byId.has(id)) currentId = id
}

registerSite(tidalShallows)

export * from './types'