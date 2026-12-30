import { DoorNode, ItemNode, WallNode, WindowNode } from '@pascal-app/core'
import { layoutDocument, startingScene, deviceId, acDeviceId, findWallMount } from '../scene.mjs'
import { furnitureById } from '../furniture-catalog.mjs'

export const rooms = [
  { id: 'living', name: '客厅', english: 'Living room', x: 0, z: 0, w: 5, d: 4, color: '#e8c99f' },
  { id: 'kitchen', name: '厨房', english: 'Kitchen', x: 5, z: 0, w: 3, d: 4, color: '#bfcfc0' },
  { id: 'study', name: '书房', english: 'Study', x: 0, z: 4, w: 3, d: 3, color: '#d9c5dc' },
  { id: 'hall', name: '过道', english: 'Hall', x: 3, z: 4, w: 7.6, d: 1.2, color: '#e7d5b9' },
  { id: 'bath', name: '卫生间', english: 'Bathroom', x: 8, z: 1.6, w: 2.6, d: 2.4, color: '#d0d9d7' },
  { id: 'bedroom', name: '主卧', english: 'Main bedroom', x: 3, z: 5.2, w: 5, d: 3, color: '#bfccd9' },
  { id: 'guest', name: '次卧', english: 'Second bedroom', x: 8, z: 5.2, w: 3.4, d: 2.8, color: '#e0ccbc' },
]

export const curtainDevices = [
  { id: 'shade-living', room: 'living', name: '客厅窗帘', english: 'Living room curtains', opening: 75, color: '#d0ac81' },
  { id: 'shade-kitchen', room: 'kitchen', name: '厨房卷帘', english: 'Kitchen blind', opening: 80, color: '#cacbb1', roller: true },
  { id: 'shade-study', room: 'study', name: '书房窗帘', english: 'Study curtains', opening: 65, color: '#819f96' },
  { id: 'shade-bath', room: 'bath', name: '卫生间防水卷帘', english: 'Bathroom privacy blind', opening: 25, color: '#c1d0d0', roller: true },
  { id: 'shade', room: 'bedroom', name: '主卧窗帘', english: 'Main bedroom curtains', opening: 35, color: '#bb846c' },
  { id: 'shade-balcony', room: 'balcony', name: '阳台遮阳篷', english: 'Balcony awning', opening: 75, color: '#a37864', roller: true },
  { id: 'shade-guest', room: 'guest', name: '次卧窗帘', english: 'Second bedroom curtains', opening: 55, color: '#a4a2b8' },
].map((device) => ({ ...device, type: 'Curtains' }))

const windowCurtains = {
  window_dashboard_0: 'shade-living', window_dashboard_1: 'shade-kitchen',
  window_dashboard_3: 'shade-study', window_dashboard_5: 'shade-bath',
  window_dashboard_7: 'shade', window_dashboard_8: 'shade', window_dashboard_18: 'shade-guest',
}

export const devices = [
  { id: deviceId, room: 'living', name: '客厅落地灯', english: 'Floor lamp', type: 'Light', on: false },
  { id: 'tv', room: 'living', name: '客厅电视', english: 'Living room TV', type: 'TV', on: false },
  { id: 'outlet', room: 'living', name: '影音插座', english: 'Media outlet', type: 'Outlet', on: true },
  { id: 'presence', room: 'living', name: '人体存在传感器', english: 'Presence sensor', type: 'Sensor', occupied: true },
  { id: 'vacuum', room: 'living', name: '扫地机器人', english: 'Robot vacuum', type: 'Vacuum', on: false },
  { id: 'kitchen-light', room: 'kitchen', name: '厨房灯', english: 'Kitchen light', type: 'Light', on: true },
  { id: 'hood', room: 'kitchen', name: '油烟机', english: 'Range hood', type: 'Hood', on: false, speed: 2 },
  { id:'dehumidifier', room:'bath', type:'Appliance', name:'除湿机', english:'Dehumidifier' },
  { id:'exhaust', room:'bath', type:'Appliance', name:'排气扇', english:'Exhaust fan' },
  { id:'humidifier', room:'bedroom', type:'Appliance', name:'加湿器', english:'Humidifier' },
  { id:'heater', room:'study', type:'Appliance', name:'暖风机', english:'Heater' },
  { id:'fan', room:'kitchen', type:'Appliance', name:'通风扇', english:'Ventilation fan' },
  { id: acDeviceId, room: 'study', name: '书房空调', english: 'Study AC', type: 'Climate', on: false, target: 24, mode: 'Cool' },
  { id: 'router', room: 'study', name: 'Wi-Fi 路由器', english: 'Wi-Fi router', type: 'Router', on: true },
  ...curtainDevices,
  { id: 'bed-light', room: 'bedroom', name: '主卧床头灯', english: 'Main bedside lamp', type: 'Light', on: false },
  { id: 'balcony-light', room: 'balcony', name: '阳台壁灯', english: 'Balcony sconces', type: 'Light', on: false },
  { id: 'guest-light', room: 'guest', name: '次卧灯', english: 'Second bedroom light', type: 'Light', on: false },
  { id: 'bath-light', room: 'bath', name: '卫生间灯', english: 'Bathroom light', type: 'Light', on: false },
]

export function lightAt(hour) {
  const sun = Math.max(0, Math.sin((hour - 6) * Math.PI / 12))
  const warm = Math.max(0, 1 - sun * 1.8)
  const angle = (hour - 6) * Math.PI / 12
  return { sun, warm, angle }
}

export function sampleLayout() {
  const segments = [
    [[0, 0], [5, 0], [['window', 2.45, 2.2]]],
    [[5, 0], [8, 0], [['window', 1.45, 1.42]]],
    [[0, 0], [0, 4], [['door', 3.34, .92]]],
    [[0, 4], [0, 7], [['window', 1.62, 1.45]]],
    [[8, 0], [8, 1.6], []],
    [[8, 1.6], [10.6, 1.6], [['window', 1.77, .74]]],
    [[10.6, 1.6], [10.6, 5.2], []],
    [[0, 7], [3, 7], []],
    [[3, 8.2], [8, 8.2], [['window', 2.85, 1.9]]],
    [[5, 0], [5, 4], [['door', 2.72, .98, 'outward']]],
    [[0, 4], [3, 4], [['door', 2.21, .87]]],
    [[3, 4], [8, 4], [['door', .98, .94]]],
    [[3, 4], [3, 8.2], []],
    [[8, 1.6], [8, 4], []],
    [[8, 4], [10.6, 4], [['door', .51, .82, 'outward']]],
    [[3, 5.2], [8, 5.2], [['door', 1.06, .89]]],
    [[8, 5.2], [11.4, 5.2], [['door', .68, .87]]],
    [[8, 5.2], [8, 8.2], []],
    [[11.4, 5.2], [11.4, 8], [['window', 1.43, 1.42]]],
    [[8, 8], [11.4, 8], []],
  ]
  const walls = segments.flatMap(([start, end, openings], index) => {
    const wallId = `wall_dashboard_${index}`
    const children = openings.map(([type, offset, width, side]) => type === 'door'
      ? DoorNode.parse({
        id: `door_dashboard_${index}`, parentId: wallId, wallId, width, height: 2.08,
        position: [offset, 0, 0], swingAngle: 1.36,
        swingDirection: side || 'inward',
      })
      : WindowNode.parse({
        id: `window_dashboard_${index}`, parentId: wallId, wallId, width, height: .87,
        position: [offset, 1.245, 0], metadata: { curtainDevice: windowCurtains[`window_dashboard_${index}`] }, columnRatios: [.5, .5],
      }))
    return [WallNode.parse({
      id: wallId, parentId: 'level_demo', start, end, thickness: .13, height: 2.4,
      children: children.map(({ id }) => id),
    }), ...children]
  })
  const furniture = [
    ['rug', 2.48, 1.62, Math.PI / 2], ['demo-sofa', 1.12, 1.48, Math.PI / 2],
    ['coffee-table', 2.32, 1.53, Math.PI / 2],
    ['floor-lamp', .36, .44], ['demo-foliage', 4.49, 3.48],
    ['demo-dining-table', 6.71, 2.06],
    ['demo-chair', 6.71, 1.39], ['demo-chair', 6.71, 2.74, Math.PI],
    ['demo-desk', 1.0, 4.47], ['demo-chair', 1.02, 5.19, Math.PI],
    ['demo-bookcase', 2.69, 6.23, -Math.PI / 2],
    ['rug', 5.84, 7.08], ['demo-bed', 5.85, 6.56],
    ['demo-kitchen', 6.5, .41], ['demo-media-console', 4.68, 1.49, -Math.PI / 2],
    ['demo-foliage', 7.48, 7.62], ['stool', 7.16, 5.62],
    ['demo-sideboard', 6.47, 4.29], ['ceramic-vase', 6.76, 4.32, 0, .91],
    ['demo-print', .094, 1.23, Math.PI / 2, 1.04],
    ['demo-poster', .094, 4.44, Math.PI / 2, 1.01],
    ['demo-print', 5.85, 5.295, 0, 1.12], ['demo-sideboard', 7.73, 6.19, -Math.PI / 2],
    ['demo-single-bed', 10.43, 6.43], ['stool', 9.60, 5.61], ['demo-sideboard', 9.21, 7.71, Math.PI],
    ['demo-basin', 10.26, 3.19, -Math.PI / 2], ['demo-toilet', 9.10, 2.04],
    ['demo-shower', 10.064, 2.16], ['ceramic-vase', 9.23, 7.77, 0, .91],
  ].map(([assetId, x, z, rotation = 0, y = 0], index) => {
    const asset = furnitureById(assetId)
    return ItemNode.parse({
      id: assetId === 'floor-lamp' ? 'item_dashboard_lamp' : `item_dashboard_${index}`,
      parentId: 'level_demo', name: asset.name, asset, position: [x, y, z], rotation: [0, rotation, 0],
    })
  })
  const scene = startingScene([...walls.filter((node) => node.type === 'wall'), ...furniture])
  for (const node of walls) scene.nodes[node.id] = node
  scene.nodes.level_demo.metadata.havenVersion = 2
  const asset = furnitureById('wall-ac')
  const mount = findWallMount(scene.nodes, 'level_demo', asset, 2.9, 4.96)
  const ac = ItemNode.parse({id:'item_dashboard_ac', asset, name:asset.name, ...mount})
  scene.nodes[ac.id] = ac
  scene.nodes[ac.parentId].children.push(ac.id)
  return layoutDocument(scene, { item_dashboard_lamp: deviceId, [ac.id]: acDeviceId })
}

export function planGeometry(document) {
  const nodes = Object.values(document.scene.nodes)
  const walls = nodes.filter(({ type }) => type === 'wall')
  const openingsByWall = new Map()
  for (const node of nodes) {
    if (node.type !== 'door' && node.type !== 'window') continue
    const wallId = node.wallId || node.parentId
    const openings = openingsByWall.get(wallId) ?? []
    openings.push(node)
    openingsByWall.set(wallId, openings)
  }
  const items = nodes.filter(n => n.type === 'item' && n.asset?.attachTo !== 'wall-side')
  // Older Haven documents predate the version marker. Look for the family of
  // sample nodes rather than using the presence of one editable wall.
  const version = document.scene.nodes.level_demo?.metadata?.havenVersion
  const sample = Boolean(version) || nodes.some(n => n.id.startsWith('wall_dashboard_'))
  const expanded = version >= 2 || nodes.some(n => /^wall_dashboard_1[5-9]$/.test(n.id))
  const legacyRooms = rooms.filter(({ id }) => ['living', 'kitchen', 'study', 'bedroom'].includes(id))
    .map((room) => room.id === 'bedroom' ? { ...room, z: 4 } : room)
  const points = [...walls.flatMap(({ start, end }) => [start, end]), ...items.map(({ position }) => [position[0], position[2]])]
  const extents = points.length ? points : [[0, 0], [8, 7]]
  const xs = extents.map(([x]) => x)
  const zs = extents.map(([, z]) => z)
  const x = Math.min(...xs)
  const z = Math.min(...zs)
  const w = Math.max(...xs) - x || 1
  const d = Math.max(...zs) - z || 1
  return { sample, expanded, walls, openingsByWall, items, rooms: sample ? (expanded ? rooms : legacyRooms) : [{ id: 'living', name: '已保存户型', english: 'Saved layout', x, z, w, d, color: '#e8c99f' }], x, z, w, d }
}

export function windowCurtainId(window) {
  return window.metadata?.curtainDevice ?? windowCurtains[window.id]
}

export function curtainMount(plan, device) {
  for (const wall of plan.walls) {
    const opening = plan.openingsByWall.get(wall.id)?.find((node) =>
      node.type === 'window' && node.openingKind !== 'opening' && windowCurtainId(node) === device.id)
    if (!opening) continue
    const room = plan.rooms.find(({ id }) => id === device.room)
    if (!room) continue
    const angle = Math.atan2(wall.end[1] - wall.start[1], wall.end[0] - wall.start[0])
    const x = wall.start[0] + Math.cos(angle) * opening.position[0]
    const z = wall.start[1] + Math.sin(angle) * opening.position[0]
    const [nx, nz] = [-Math.sin(angle), Math.cos(angle)]
    const facing = nx * (room.x + room.w / 2 - x) + nz * (room.z + room.d / 2 - z) < 0 ? -1 : 1
    const inset = (wall.thickness || .13) / 2 + .09
    const windowTop = opening.position[1] + opening.height / 2
    return {
      position: [x + nx * facing * inset, windowTop + .26, z + nz * facing * inset],
      angle: facing === 1 ? angle : angle + Math.PI,
      width: opening.width + .10,
      height: device.roller ? opening.height + .06 : opening.height + .29,
    }
  }
  return null
}

export function wallRuns(wall, openings = []) {
  const dx = wall.end[0] - wall.start[0]
  const dz = wall.end[1] - wall.start[1]
  const length = Math.hypot(dx, dz)
  let cursor = 0
  const runs = []
  for (const opening of [...openings].sort((a, b) => a.position[0] - b.position[0])) {
    const from = Math.max(0, cursor, opening.position[0] - opening.width / 2)
    const to = Math.min(length, opening.position[0] + opening.width / 2)
    if (to <= from) continue
    if (from > cursor) runs.push({ from: cursor, to: from })
    runs.push({ from, to, opening })
    cursor = to
  }
  if (length > cursor) runs.push({ from: cursor, to: length })
  return { length, angle: Math.atan2(dz, dx), runs }
}

// Cut long shared walls at the room boundary. Keep original wall coordinates
// when resolving openings, including windows on a reversed wall.
export function roomWallRuns(wall, openings, room) {
  const { angle, runs } = wallRuns(wall, openings)
  if (!room) return { angle, runs }
  const [x,z] = wall.start
  const dx = Math.cos(angle), dz = Math.sin(angle)
  let low = 0, high = Infinity
  for (const [origin, direction, start, size] of [[x,dx,room.x,room.w],[z,dz,room.z,room.d]]) {
    if (Math.abs(direction) < .00001) {
      if (origin < start-.001 || origin > start+size+.001) return { angle, runs: [] }
    } else {
      const a = (start-origin)/direction, b = (start+size-origin)/direction
      low = Math.max(low, Math.min(a,b))
      high = Math.min(high, Math.max(a,b))
    }
  }
  return { angle, runs: runs.map(run => ({
    ...run, from: Math.max(low,run.from), to: Math.min(high,run.to),
  })).filter(run => run.to - run.from > .001) }
}
