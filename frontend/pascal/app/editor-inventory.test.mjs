import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sampleLayout } from './dashboard/model.mjs'
import { readLayout, inventoryRows } from './editor-inventory.mjs'
import { layoutDocument } from './scene.mjs'

test('the furnished inventory and its assignment survive a full JSON round trip', () => {
  const doc = sampleLayout()
  const lamp = doc.scene.nodes.item_dashboard_lamp
  lamp.name = 'Reading lamp'
  lamp.metadata = { ...lamp.metadata, roomId: 'study' }
  const chair = Object.values(doc.scene.nodes).find(n=>n.asset?.id==='demo-chair')
  chair.metadata = {...chair.metadata,roomId:'guest'}
  const saved = JSON.stringify(layoutDocument(doc.scene, doc.bindings))
  const { scene, bindings } = readLayout(saved)
  assert.deepEqual(bindings, doc.bindings)
  const items = inventoryRows(scene.nodes, 'en', { search: 'READ', category: 'Lighting', room: 'living' })
  assert.equal(inventoryRows(scene.nodes,'en',{room:'guest'}).find(r=>r.item.id===chair.id)?.room,'guest')
  assert.equal(items.length, 1)
  assert.equal(items[0].name, 'Reading lamp')
  assert.equal(items[0].room, 'living')
  assert.equal(inventoryRows(scene.nodes, 'zh', { search: '落地灯', room: 'study' }).length, 0)
  assert.equal(inventoryRows(scene.nodes, 'zh', { search: '落地灯' }).length, 1)
  assert.equal(inventoryRows(scene.nodes, 'zh').length, 31)
  assert.equal(inventoryRows(scene.nodes, 'en', { search: 'AC-1' })[0].room, 'study')
})

test('an invalid import refuses remote assets, unknown bindings and broken parent links', () => {
  const doc = sampleLayout()
  const lamp = doc.scene.nodes.item_dashboard_lamp
  lamp.asset.src = 'https://example.com/untrusted.glb'
  assert.throws(() => readLayout(JSON.stringify(doc)))
  lamp.asset.src = '/models/linen-floor-lamp.glb'
  doc.bindings[lamp.id] = 'ac-1'
  assert.throws(() => readLayout(JSON.stringify(doc)))
  doc.bindings[lamp.id] = 'lamp-7'
  lamp.parentId = lamp.id
  assert.throws(() => readLayout(JSON.stringify(doc)))
})
