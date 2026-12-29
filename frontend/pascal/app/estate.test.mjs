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
  assert.equal(devices.length,25)
  assert.equal(new Set(devices.map(d=>d.id)).size,devices.length)
  const terrace=floors[1].rooms.find(r=>r.id==='balcony')
  assert.deepEqual([terrace.z,terrace.w,terrace.d],[8.2,12.24,2.02])
  const access=floors[1].walls.find(wall=>wall.id==='wall_dashboard_7')
  assert.deepEqual(access.start,[0,terrace.z])
  assert.equal(floors[1].openingsByWall.get(access.id)[0].openingKind,'opening')
  assert.deepEqual(devices.filter(d=>d.room==='balcony').map(d=>d.id).sort(),['balcony-light','shade-balcony'])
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

test('the stock legacy balcony door connects to the new terrace without changing the saved document',()=>{
  const layout = villaLayout()
  const { wall_dashboard_7: wall, door_dashboard_7: door } = layout.scene.nodes
  Object.assign(wall, {start:[0,7],end:[3,7]})
  Object.assign(door, {width:.84,height:2.08,openingKind:'door'})
  layout.scene.nodes.item_dashboard_lamp.position = [5.2,0,2.5]

  const upper = floorPlans(layout)[1]
  assert.deepEqual(upper.walls.find(entry=>entry.id===wall.id).start,[0,8.2])
  assert.equal(upper.openingsByWall.get(wall.id)[0].openingKind,'opening')
  assert.deepEqual(wall.start,[0,7])

  const imported = readLayout(JSON.stringify(layout))
  assert.deepEqual(imported.scene.nodes[wall.id].start,[0,8.2])
  assert.deepEqual(imported.scene.nodes.item_dashboard_lamp.position,[5.2,0,2.5])

  door.width = .9
  assert.deepEqual(floorPlans(layout)[1].walls.find(entry=>entry.id===wall.id).start,[0,7])
})

test('the garage turn stays on pavement and leaving follows the road without a jump',async()=>{
  const { carriageway, drivewayApron, vehiclePose } = await import('./dashboard/garage-path.mjs')
  const garageAndDriveway = {west:11.43,east:15.78,near:2.1,far:13.18}
  for (const phase of ['arriving','reversing','pulling-away']) {
    const pavement = phase === 'pulling-away' ? [carriageway] :
      [garageAndDriveway, drivewayApron, ...(phase === 'arriving' ? [carriageway] : [])]
    for (let sample = 0; sample <= 100; sample++) {
      const {x,z,yaw} = vehiclePose(phase,sample/100)
      for (const side of [-1.08,1.08]) for (const end of [-2.24,2.24]) {
        const px=x+side*Math.cos(yaw)+end*Math.sin(yaw)
        const pz=z-side*Math.sin(yaw)+end*Math.cos(yaw)
        assert.ok(pavement.some(({west,east,near,far})=>px>=west&&px<=east&&pz>=near&&pz<=far),
          `${phase} ${sample}% leaves pavement at (${px}, ${pz})`)
      }
    }
  }
  const stop = vehiclePose('reversing',1), start = vehiclePose('pulling-away',0)
  assert.ok(Math.abs(stop.x-start.x)<1e-10)
  assert.ok(Math.abs(stop.z-start.z)<1e-10)
  assert.equal(stop.yaw,start.yaw)
  assert.equal(stop.distance,start.distance)
  assert.ok(vehiclePose('pulling-away',.5).x>start.x)
})
