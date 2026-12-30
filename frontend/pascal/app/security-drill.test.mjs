import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {newDrill, updateDrill} from './dashboard/security-drill.mjs'

function travel(state, type, now, fields = {}) {
  return updateDrill(state, {type, now, ...fields})
}

test('Away mode counts down once, then simulates a local lock and lights alert', () => {
  let state = travel(newDrill(), 'arm', 1_000, {mode:'away'})
  state = travel(state, 'sensor', 2_000, {sensor:'door'})
  assert.equal(state.deadline, 14_000)
  assert.deepEqual(state.sensors, {door:true, window:false, motion:false})
  state = travel(state, 'sensor', 9_000, {sensor:'motion'})
  assert.equal(state.deadline, 14_000)
  assert.equal(travel(state, 'tick', 13_999), state)
  state = travel(state, 'tick', 15_000)
  assert.equal(state.phase, 'alert')
  assert.equal(state.locked, true)
  assert.equal(state.lights, true)
  assert.deepEqual(state.log[0], {type:'alert', now:14_000, sensor:'door'})
  assert.equal(travel(state, 'tick', 20_000), state)
})

test('Home mode ignores motion and disarming cancels the active entry countdown', () => {
  let state = travel(newDrill(), 'arm', 1_000, {mode:'home'})
  state = travel(state, 'sensor', 2_000, {sensor:'motion'})
  assert.equal(state.phase, 'ready')
  assert.equal(state.sensors.motion, true)
  state = travel(state, 'sensor', 3_000, {sensor:'window'})
  assert.equal(state.phase, 'entry')
  state = travel(state, 'arm', 4_000, {mode:'disarmed'})
  assert.equal(state.locked, false)
  assert.equal(travel(state, 'tick', 18_000).phase, 'ready')
  assert.equal(state.log[0].mode, 'disarmed')
})

test('Night mode lights the simulation before an incident; reset clears sensors and keeps the log', () => {
  let state = travel(newDrill(), 'arm', 1_000, {mode:'night'})
  assert.equal(state.lights, true)
  state = travel(state, 'sensor', 2_000, {sensor:'motion'})
  assert.equal(state.phase, 'entry')
  state = travel(state, 'reset', 3_000)
  assert.equal(state.mode, 'disarmed')
  assert.equal(state.lights, false)
  assert.deepEqual(state.sensors, {door:false, window:false, motion:false})
  assert.deepEqual(state.log.map(entry => entry.type), ['reset', 'sensor', 'arm'])
})

test('Arming with an already tripped monitored sensor starts the countdown', () => {
  const open = travel(newDrill(), 'sensor', 1_000, {sensor:'door'})
  const armed = travel(open, 'arm', 2_000, {mode:'away'})
  assert.equal(armed.phase, 'entry')
  assert.equal(armed.source, 'door')
  assert.equal(armed.deadline, 14_000)
})
