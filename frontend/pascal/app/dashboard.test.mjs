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
