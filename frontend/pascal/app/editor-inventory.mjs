import { validateBuildJson } from '@pascal-app/core'
import { isVilla, storeys, upgradeBalconyAccess } from './dashboard/villa.mjs'
import { rooms, devices } from './dashboard/model.mjs'
import { furnitureAssets } from './furniture-catalog.mjs'
import { furnitureName, furnitureCategory } from './furniture-labels.mjs'
import {
  deviceId, boundedAcPosition, deviceForTemplate, importWeek13Layout,
  layoutId, mountedPlanPosition, proceduralFloorLamp,
} from './scene.mjs'

export function inventoryRows(nodes, language, { search = '', category, room } = {}) {
  const query = search.trim().toLowerCase()
  const furnished = Boolean(nodes.level_demo?.metadata?.havenVersion || Object.keys(nodes).some((id) => id.startsWith('wall_dashboard_')))
  return Object.values(nodes).filter((node) => node.type === 'item').flatMap((item) => {
    const { asset, metadata, position } = item
    if (category && asset.category !== category) return []
    const wall = nodes[item.parentId]
    const mounted = asset.attachTo === 'wall-side' && wall?.type === 'wall'
    const [x, z] = mounted ? mountedPlanPosition(item, wall) : [position[0], position[2]]
    const configuredRoom = devices.find(d => d.id === deviceForTemplate(asset.id))?.room
    const floorId = mounted ? wall.parentId : item.parentId
    const areas = isVilla(nodes) ? storeys[Number(floorId==='level_upper')] : rooms
    const roomId = configuredRoom || metadata?.roomId || (furnished && areas.find((r) =>
      x >= r.x && z >= r.z && x <= r.x + r.w && z <= r.z + r.d)?.id) || ''
    if (room && room !== roomId) return []
    const label = furnitureName(asset, language)
    const name = item.name && item.name !== asset.name ? item.name : label
    const terms = [name, label, asset.name, asset.category, furnitureCategory(asset.category), deviceForTemplate(asset.id)]
    if (!terms.some((term) => term?.toLowerCase().includes(query))) return []
    return [{ item, floorId, name, room: roomId, configuredRoom, x, z }]
  })
}

function requireValid(condition) {
  if (!condition) throw new Error('Invalid Haven layout')
}

// Import the entire floor plan, keeping IDs and mounts together. Never accept
// remote assets from an imported document or run the editor with a partial graph.
export function readLayout(text) {
  const doc = JSON.parse(text)
  if (!doc?.scene) return importWeek13Layout(doc)
  const { scene, bindings } = doc
  requireValid(doc.id === layoutId && doc.version === 1 && bindings && typeof bindings === 'object' && !Array.isArray(bindings))
  const { nodes, rootNodeIds } = scene
  requireValid(nodes && Object.keys(nodes).length <= 3000 && Array.isArray(rootNodeIds) && rootNodeIds.length > 0)
  const assets = [...furnitureAssets, proceduralFloorLamp]
  const visited = new Set()
  const pending = rootNodeIds.map((id) => [id, null])
  while (pending.length) {
    const [id, parent] = pending.pop()
    const node = nodes[id]
    requireValid(typeof id === 'string' && Object.hasOwn(nodes, id) && node.id === id && !visited.has(id))
    requireValid((node.parentId ?? null) === parent && (parent !== null || node.type === 'site'))
    visited.add(id)
    if (node.type === 'site') requireValid(!parent && node.children?.some((key) => nodes[key]?.type === 'building'))
    if (node.type === 'building') requireValid(nodes[parent]?.type === 'site' && node.children?.some((key) => nodes[key]?.type === 'level'))
    if (node.type === 'level') requireValid(nodes[parent]?.type === 'building')
    if (node.type === 'wall') requireValid(nodes[parent]?.type === 'level' && (node.start[0] !== node.end[0] || node.start[1] !== node.end[1]))
    if (node.type === 'item') {
      const { asset } = node
      requireValid(assets.some((template) => template.id === asset.id && template.src === asset.src))
      requireValid(!asset.thumbnail || asset.thumbnail.startsWith('/thumbnails/'))
      requireValid(!node.metadata?.roomId || (isVilla(nodes) ? storeys.flat() : rooms).some((room) => node.metadata.roomId === room.id))
    }
    for (const child of node.children ?? []) pending.push([child, id])
  }
  requireValid(visited.size === Object.keys(nodes).length)
  requireValid(new Set(Object.values(bindings)).size === Object.keys(bindings).length)
  for (const [key, device] of Object.entries(bindings)) {
    const item = nodes[key]
    requireValid(item?.type === 'item' && device === deviceForTemplate(item.asset.id))
    const parent = nodes[item.parentId]
    if (device !== deviceId) {
      const expected = boundedAcPosition(item, parent, item.position)
      requireValid(expected && expected.every((value, index) => Math.abs(value - item.position[index]) < 1e-6))
      requireValid(['front', 'back'].includes(item.side) && item.rotation[0] === 0 &&
        item.rotation[1] === (item.side === 'back' ? Math.PI : 0) && item.rotation[2] === 0)
    } else requireValid(parent?.type === 'level')
  }
  const result = validateBuildJson(scene)
  requireValid(result.ok && result.schemaIssueCount === 0 && !Object.keys(result.stats.unknownTypes).length)
  return { scene: upgradeBalconyAccess(result.parsed), bindings }
}
