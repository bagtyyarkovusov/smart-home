import { balconyLight, balconyShade } from './balcony.mjs'
import { curtainMount, devices } from './model.mjs'
import { deviceId, acDeviceId, curtainId, findBoundItem, mountedPlanPosition } from '../scene.mjs'

const positions = {
  tv: [4.70, 1.334, 1.49], outlet: [.096, .43, 2.48], presence: [3.99, 1.45, .096],
  vacuum: [3.17, .42, 3.57], hood: [5.72, 1.84, .29], router: [.494, 1.079, 4.36],
  'kitchen-light': [7.61, 1.46, .107], 'guest-light': [9.60, .45, 5.61],
  'bath-light': [8.56, 1.48, 1.707], 'bed-light': [7.16, .45, 5.62],
  exhaust: [10.49, 1.44, 3.72], dehumidifier: [8.414, .006, 2.09],
  humidifier: [3.48, .006, 7.68], heater: [2.46, .006, 5.19], fan: [7.89, 1.44, 2.26],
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
      if (plan.levelId && (id === deviceId ? item.parentId : wall?.parentId) !== plan.levelId) return []
      const [x,z] = id === deviceId ? [item.position[0], item.position[2]] : mountedPlanPosition(item, wall)
      const position = [x,item.position[1]+item.asset.dimensions[1]+.2,z]
      const rotation = id === acDeviceId ? -Math.atan2(wall.end[1]-wall.start[1], wall.end[0]-wall.start[0]) + item.rotation[1] : 0
      const label = item.name && item.name !== item.asset.name ? {name:item.name,english:item.name} : {}
      const mount = id === curtainId ? {position,width:item.asset.dimensions[0],height:item.asset.dimensions[1],
        angle:Math.atan2(wall.end[1]-wall.start[1],wall.end[0]-wall.start[0])} : undefined
      const area=plan.levelId && plan.rooms.find(r=>x>=r.x && x<=r.x+r.w && z>=r.z && z<=r.z+r.d)
      return [{...device, ...label, physicalRoom:area?.id || device.room, position, rotation, mount}]
    }
    if (!plan.sample || !room) return []
    if (id === 'shade-balcony') return [{...device,mount:balconyShade,position:balconyShade.position}]
    if (id === 'balcony-light') return [{...device,position:balconyLight,labelHeight:.24}]
    if (device.type === 'Curtains') {
      const mount = curtainMount(plan, device)
      return mount ? [{...device, mount, position:mount.position}] : []
    }
    // The original four-room layout has no hallway and ends at z=7.
    let position = (!plan.expanded && id === 'humidifier' ? [3.48,.006,6.54] : positions[id]) ?? [room.x+room.w/2, 1, room.z+room.d/2]
    if (plan.levelId && room.id==='bath') position=[position[0]+.8,position[1],position[2]+1]
    const labelHeight = device.type === 'Appliance' || device.type === 'Light' ? (position[1] < .5 ? .78 : .24) : 0
    return [{...device,position,labelHeight}]
  })
}
