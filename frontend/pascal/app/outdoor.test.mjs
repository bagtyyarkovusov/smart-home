import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {newOutdoor, updateOutdoor} from './dashboard/outdoor.mjs'

test('A timed pool pump stops on its deadline while a manually started pump remains on', () => {
  let state = updateOutdoor(newOutdoor(), {type:'pumpTimer', minutes:5, now:1_000})
  assert.equal(state.pump, true)
  assert.equal(state.pumpUntil, 301_000)
  assert.equal(updateOutdoor(state, {type:'tick', now:300_999}), state)
  state = updateOutdoor(state, {type:'tick', now:301_000})
  assert.equal(state.pump, false)
  assert.equal(state.pumpUntil, null)
  state = updateOutdoor(state, {type:'pump', now:302_000})
  assert.equal(updateOutdoor(state, {type:'tick', now:910_000}).pump, true)
})

test('Terrace lights and the swim pump timer compose without touching the pedestrian gate', () => {
  let state = updateOutdoor(newOutdoor(), {type:'gate', now:1_000})
  state = updateOutdoor(state, {type:'scene', scene:'swim', now:2_000})
  assert.equal(state.shade, true)
  assert.equal(state.pumpUntil, 902_000)
  state = updateOutdoor(state, {type:'scene', scene:'terrace', now:3_000})
  assert.equal(state.gate, true)
  assert.equal(state.poolLights, true)
  assert.equal(state.patioLights, true)
  assert.equal(state.shade, false)
  assert.equal(state.pumpUntil, 902_000)
})

test('Irrigation can be stopped manually and the garden scene starts a fresh five-minute cycle', () => {
  let state = updateOutdoor(newOutdoor(), {type:'irrigation', now:1_000})
  assert.equal(state.irrigationUntil, 301_000)
  state = updateOutdoor(state, {type:'irrigation', now:2000})
  assert.equal(state.irrigationUntil, null)
  state = updateOutdoor(state, {type:'scene', scene:'garden', now:3_000})
  assert.equal(state.irrigationUntil, 303_000)
  assert.equal(updateOutdoor(state, {type:'tick', now:303_000}).irrigationUntil, null)
})
