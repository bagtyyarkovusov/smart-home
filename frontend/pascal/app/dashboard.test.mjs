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
