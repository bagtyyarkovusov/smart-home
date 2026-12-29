import test from 'node:test'
import assert from 'node:assert/strict'
import {sampleLayout, planGeometry, devices, curtainMount} from './dashboard/model.mjs'
import {placedDevices} from './dashboard/placement.mjs'

test('a windowless wall edit retains six window controls and rooms', () => {
  const document = sampleLayout()
  delete document.scene.nodes.wall_dashboard_19
  const plan = planGeometry(document)
  assert.equal(plan.rooms.filter(r => r.id !== 'hall').length, 6)
  assert.equal(devices.filter(d => d.type === 'Curtains' && curtainMount(plan,d)).length, 6)
})

test('removed devices cannot be controlled from inventory or scene targets', () => {
  const doc = sampleLayout()
  const ids = () => placedDevices(doc, planGeometry(doc)).map(d => d.id)
  assert.ok(ids().includes('lamp-7') && ids().includes('ac-1'))
  delete doc.scene.nodes.item_dashboard_lamp
  delete doc.bindings.item_dashboard_lamp
  assert.ok(!ids().includes('lamp-7'))
  delete doc.scene.nodes.window_dashboard_3
  assert.ok(!ids().includes('shade-study'))
})

test('a curtain placed on a straight wall survives JSON import and exposes its mount',async()=>{
  const { furnitureById } = await import('./furniture-catalog.mjs')
  const { findWallMount,startingScene,layoutDocument } = await import('./scene.mjs')
  const { readLayout } = await import('./editor-inventory.mjs')
  const { WallNode,ItemNode } = await import('@pascal-app/core')
  const wall = WallNode.parse({id:'wall_room',parentId:'level_demo',start:[0,0],end:[5,0],height:2.5,children:[]})
  const scene=startingScene([wall])
  const asset=furnitureById('wall-curtain')
  assert.ok(asset)
  const mount=findWallMount(scene.nodes,'level_demo',asset,2,.1)
  const item=ItemNode.parse({asset,...mount})
  scene.nodes[item.id]=item
  wall.children.push(item.id)
  const doc=layoutDocument(scene,{[item.id]:'shade-living'})
  const restored=readLayout(JSON.stringify(doc))
  const [curtain]=placedDevices(restored,planGeometry(restored))
  assert.equal(curtain.id,'shade-living')
  assert.equal(curtain.mount.width,1.6)
})

test('floor appliances fit the sample and leave clear access at doors and furniture', () => {
  const doc = sampleLayout()
  const plan = planGeometry(doc)
  const controls = placedDevices(doc, plan)
  for (const id of ['heater', 'dehumidifier', 'humidifier']) {
    const { position: [x,y,z], room } = controls.find(device => device.id === id)
    const area = plan.rooms.find(r => r.id === room)
    const radius = id === 'humidifier' ? .16 : .25
    assert.ok(y >= .005 && y < .01, id)
    assert.ok(Math.min(x-area.x,area.x+area.w-x,z-area.z,area.z+area.d-z) > radius+.065, id)
    for (const item of plan.items.filter(item => item.position[1] === 0 && item.asset.id !== 'rug')) {
      const [width,,depth] = item.asset.dimensions
      const [w,d] = item.rotation[1] ? [depth,width] : [width,depth]
      const dx = Math.max(0, Math.abs(x-item.position[0])-w/2)
      const dz = Math.max(0, Math.abs(z-item.position[2])-d/2)
      assert.ok(Math.hypot(dx,dz) > radius, id + ' near ' + item.id)
    }
    for (const wall of plan.walls) {
      for (const door of plan.openingsByWall.get(wall.id) ?? []) {
        if (door.type !== 'door') continue
        const dx = wall.start[0] === wall.end[0] ? 0 : door.position[0]
        const dz = dx === 0 ? door.position[0] : 0
        const distance = Math.hypot(x-wall.start[0]-dx,z-wall.start[1]-dz)
        assert.ok(distance > door.width + radius, id + ' near ' + door.id)
      }
    }
  }
})

test('a room close-up clips reversed shared walls without losing door coordinates', async () => {
  const { roomWallRuns } = await import('./dashboard/model.mjs')
  const room = { x: 1, z: 3, w: 3, d: 2 }
  const wall = { start: [1, 8], end: [1, 0] }
  const door = { type: 'door', position: [4,0,0], width: .8 }
  assert.deepEqual(roomWallRuns(wall, [door], room).runs, [
    { from: 3, to: 3.6 }, { from: 3.6, to: 4.4, opening: door }, { from: 4.4, to: 5 },
  ])
  assert.deepEqual(roomWallRuns(wall, [door], { ...room, x: 2 }).runs, [])
})
