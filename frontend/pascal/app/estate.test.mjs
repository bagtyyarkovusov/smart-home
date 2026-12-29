import assert from 'node:assert/strict'
import test from 'node:test'
import {villaLayout, floorPlans} from './dashboard/villa.mjs'
import {readLayout} from './editor-inventory.mjs'
import {placedDevices} from './dashboard/placement.mjs'
import {sampleLayout} from './dashboard/model.mjs'

test('the villa round-trips two editable storeys with their own walls and mounts',()=>{
  const doc = readLayout(JSON.stringify(villaLayout()))
  const floors = floorPlans(doc)
  assert.equal(floors.length,2)
  assert.equal(floors[0].rooms.some(r=>r.id==='living'),true)
  assert.equal(floors[1].rooms.some(r=>r.id==='bedroom'),true)
  const devices = floors.flatMap(plan=>placedDevices(doc,plan))
  assert.equal(devices.length,23)
  assert.equal(new Set(devices.map(d=>d.id)).size,23)
  assert.ok(placedDevices(doc,floors[1]).some(d=>d.id==='ac-1'))
  assert.ok(placedDevices(doc,floors[0]).some(d=>d.id==='lamp-7'))
  assert.ok(floors[0].items.every(n=>n.parentId==='level_demo'))
  assert.ok(floors[1].items.every(n=>n.parentId==='level_upper'))
  assert.equal(floorPlans(sampleLayout()).length,1)
})

test('moving a bound lamp changes its physical location without changing its controls',()=>{
  const layout=villaLayout()
  layout.scene.nodes.item_dashboard_lamp.position=[5.2,0,2.5]
  const doc=readLayout(JSON.stringify(layout))
  const lamp=placedDevices(doc,floorPlans(doc)[0]).find(d=>d.id==='lamp-7')
  assert.equal(lamp.room,'living')
  assert.equal(lamp.physicalRoom,'kitchen')
})

test('presence simulation is excluded from resident quick actions and room presets',async()=>{
  const {visiblePreset}=await import('./dashboard/automation.mjs')
  const scene={actions:[{capability:'power'},{capability:'occupied'}]}
  assert.equal(visiblePreset(scene,false),false)
  assert.equal(visiblePreset(scene,true),true)
  assert.equal(visiblePreset({actions:[{capability:'power'}]},false),true)
})
