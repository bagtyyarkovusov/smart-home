import { curtainMount, devices } from './model.mjs'
import { deviceId, acDeviceId, curtainId, findBoundItem, mountedPlanPosition } from '../scene.mjs'

const positions = {
  tv: [4.70, 1.32, 1.49], outlet: [.4, .5, 3.05], presence: [2.48, 1.55, .16],
  vacuum: [3.54, .42, 3.42], hood: [5.72, 1.84, .28], router: [.79, 1.24, 4.61],
  'kitchen-light': [7, 1.32, 1.35], 'guest-light': [9.57, 1.26, 5.70],
  'bath-light': [9.63, 1.42, 3.06], 'bed-light': [7.17, 1.03, 5.63],
  exhaust:[10.36,1.93,2.65], dehumidifier:[8.46,.54,3.25], humidifier:[4.05,.58,6.76],
  heater:[1.62,.59,6.7], fan:[7.8,1.98,2.26],
}

export function placedDevices(document, plan, registry = {}) {
  const nodes = document.scene.nodes
  const catalog = [...devices]
  // New simulator types get a generic control until assigned a custom illustration.
  for (const [id, spec] of Object.entries(registry)) {
    if (!catalog.some(d => d.id === id)) catalog.push({id, room:spec.room, name:id, english:id, type:'Appliance'})
  }
  return catalog.flatMap(device => {
    const { id } = device
    const room = plan.rooms.find(r => r.id === device.room)
    if (id === deviceId || id === acDeviceId || (id === curtainId && Object.values(document.bindings).includes(curtainId))) {
      const item = findBoundItem(nodes, document.bindings, id)
      if (!item) return []
      const wall = nodes[item.parentId]
      const [x,z] = id === deviceId ? [item.position[0], item.position[2]] : mountedPlanPosition(item, wall)
      const position = [x,item.position[1]+item.asset.dimensions[1]+.2,z]
      const rotation = id === acDeviceId ? -Math.atan2(wall.end[1]-wall.start[1], wall.end[0]-wall.start[0]) + item.rotation[1] : 0
      const label = item.name && item.name !== item.asset.name ? {name:item.name,english:item.name} : {}
      const mount = id === curtainId ? {position,width:item.asset.dimensions[0],height:item.asset.dimensions[1],
        angle:Math.atan2(wall.end[1]-wall.start[1],wall.end[0]-wall.start[0])} : undefined
      return [{...device, ...label, position, rotation, mount}]
    }
    if (!plan.sample || !room) return []
    if (device.type === 'Curtains') {
      const mount = curtainMount(plan, device)
      return mount ? [{...device, mount, position:mount.position}] : []
    }
    const position = positions[id] ?? [room.x+room.w/2, 1, room.z+room.d/2]
    return [{...device,position}]
  })
}
