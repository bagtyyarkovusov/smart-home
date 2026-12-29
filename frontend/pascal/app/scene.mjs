import { BuildingNode, DEFAULT_WALL_HEIGHT, getWallBodyCenterOffset, getWallLocalFaceZ, isCurvedWall, ItemNode, LevelNode, SiteNode, WallNode } from '@pascal-app/core'
import { validateLayout } from '../../integration/layout-document.mjs'

export const layoutId = 'week-13'
export const deviceId = 'lamp-7'
export const curtainId = 'shade-living'
export const acDeviceId = 'ac-1'
const levelId = 'level_demo'

export const proceduralFloorLamp = {
  name: 'Floor lamp', id: 'floor-lamp', dimensions: [0.4, 1.2, 0.2],
  category: 'furniture', thumbnail: '', src: '/models/floor-lamp.glb',
  scale: [1, 1, 0.625], // Fit the evaluation model's 32 cm depth to the 20 cm template.
}

export function startingScene(children = [], roomId = 'room-1') {
  // A single wall doesn't enclose a Pascal zone. The level groups this demo room.
  const level = LevelNode.parse({
    id: levelId, name: 'Demo room', parentId: 'building_demo',
    metadata: { week13Id: roomId }, children: children.map(({ id }) => id),
  })
  const building = BuildingNode.parse({ id: 'building_demo', parentId: 'site_demo', children: [level.id] })
  const site = SiteNode.parse({ id: 'site_demo', children: [building.id], showGround: false })
  return {
    nodes: Object.fromEntries([site, building, level, ...children].map((node) => [node.id, node])),
    rootNodeIds: [site.id],
  }
}

export function importWeek13Layout(document) {
  const [room] = validateLayout(document).rooms
  const [wall] = room.walls
  const [lamp] = room.items
  const wallNode = WallNode.parse({
    id: 'wall_imported', parentId: levelId, metadata: { week13Id: wall.id },
    start: wall.start.map((cm) => cm / 100), end: wall.end.map((cm) => cm / 100),
    height: 2.4, thickness: 0.15,
  })
  const itemNode = ItemNode.parse({
    id: 'item_imported', parentId: levelId, metadata: { week13Id: lamp.id },
    name: proceduralFloorLamp.name, asset: proceduralFloorLamp,
    position: [lamp.position[0] / 100, 0, lamp.position[1] / 100],
    rotation: [0, -lamp.rotationDeg * (Math.PI / 180), 0],
  })
  return {
    scene: startingScene([wallNode, itemNode], room.id),
    bindings: { [itemNode.id]: lamp.deviceId },
  }
}

const deviceTemplates = { [deviceId]: 'floor-lamp', [acDeviceId]: 'wall-ac', [curtainId]: 'wall-curtain' }

export function deviceForTemplate(templateId) {
  return Object.keys(deviceTemplates).find((id) => deviceTemplates[id] === templateId)
}

export function findBoundItem(nodes, bindings, device) {
  const id = Object.keys(bindings).find((id) =>
    bindings[id] === device && nodes[id]?.type === 'item' &&
    nodes[id].asset.id === deviceTemplates[device],
  )
  return id ? nodes[id] : undefined
}

export function findWallMount(nodes, levelId, asset, x, z) {
  let closest = 0.35
  let mount
  for (const wall of Object.values(nodes)) {
    if (wall.type !== 'wall' || wall.parentId !== levelId || isCurvedWall(wall)) continue
    const [wallX, wallZ] = wall.start
    const dx = wall.end[0] - wallX
    const dz = wall.end[1] - wallZ
    const length = Math.hypot(dx, dz)
    if (length === 0) continue

    const along = ((x - wallX) * dx + (z - wallZ) * dz) / length
    const across = ((z - wallZ) * dx - (x - wallX) * dz) / length
    const front = across >= getWallBodyCenterOffset(wall)
    const face = getWallLocalFaceZ(wall, front ? 'a' : 'b')
    const distance = Math.hypot(across - face, along - Math.max(0, Math.min(length, along)))
    if (distance >= closest) continue
    const side = front ? 'front' : 'back'
    const position = boundedAcPosition({ asset, side, scale: [1, 1, 1] }, wall, [along, 1.85])
    if (!position) continue
    closest = distance
    mount = {
      parentId: wall.id,
      side,
      position,
      rotation: [0, front ? 0 : Math.PI, 0],
    }
  }
  return mount
}

export function boundedAcPosition(item, wall, [x, y]) {
  if (wall?.type !== 'wall' || isCurvedWall(wall)) return null
  const [width, height] = item.asset.dimensions
  const [scaleX, scaleY] = item.scale
  const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1])
  const margin = width * scaleX / 2
  const top = (wall.height ?? DEFAULT_WALL_HEIGHT) - height * scaleY
  if (length < 2 * margin || top < 0) return null
  return [
    Math.min(length - margin, Math.max(margin, x)),
    Math.min(top, Math.max(0, y)),
    getWallLocalFaceZ(wall, item.side === 'front' ? 'a' : 'b'),
  ]
}

export function mountedPlanPosition(item, wall) {
  const yaw = Math.atan2(wall.end[1] - wall.start[1], wall.end[0] - wall.start[0])
  const side = item.side === 'front' ? 1 : -1
  const across = getWallLocalFaceZ(wall, side === 1 ? 'a' : 'b') + side * item.asset.dimensions[2] / 2
  const along = item.position[0]
  return [
    wall.start[0] + Math.cos(yaw) * along - Math.sin(yaw) * across,
    wall.start[1] + Math.sin(yaw) * along + Math.cos(yaw) * across,
  ]
}

// The binding belongs to the placed item ID, outside the graph and clipboard.
export function layoutDocument(scene, bindings) {
  // Pascal's autosave omits this transient flag. Plugin IDs travel in installedPlugins.
  const { hasExplicitPluginInstallState: _editorFlag, ...savedScene } = scene
  const liveBindings = Object.keys(deviceTemplates).flatMap((device) => {
    const item = findBoundItem(scene.nodes, bindings, device)
    return item ? [[item.id, device]] : []
  })
  for (const [id,device] of liveBindings) {
    if (device === deviceId) continue
    const item = scene.nodes[id]
    const wall = scene.nodes[item.parentId]
    if (wall?.type === 'wall') {
      // Pascal derives wall-side depth at render time, including after a plan move.
      const depth = getWallLocalFaceZ(wall, item.side === 'front' ? 'a' : 'b')
      if (item.position[2] !== depth) {
        const [x, y] = item.position
        savedScene.nodes = { ...scene.nodes, [id]: { ...item, position: [x, y, depth] } }
      }
    }
  }
  return {
    version: 1,
    id: layoutId,
    scene: savedScene,
    bindings: Object.fromEntries(liveBindings),
  }
}
