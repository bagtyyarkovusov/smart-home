import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { projectFrame, projectReports, updateCommand } from './device-projection.mjs'

const { initialState, success, timeout } = JSON.parse(readFileSync(new URL(
  '../../../docs/contracts/week-13/lamp-scenarios.json', import.meta.url,
)))

const initial = { states: { 'lamp-7': { power: initialState } }, streamRevision: 0 }

test('success projects the confirmed revision and ignores an older snapshot', () => {
  const off = initial
  const on = projectFrame(off, success.event)
  assert.equal(on.states['lamp-7'].power.value, true)
  assert.equal(on.states['lamp-7'].power.updatedAt, '2026-11-24T08:00:00.240Z')
  assert.deepEqual(projectFrame(on, { revision: 0, state: initialState }), on)
})

test('timeout and reconnect preserve the last confirmed state and recover the command', () => {
  const off = initial
  assert.deepEqual(projectFrame(off, timeout.event), { ...initial, devices: undefined, streamRevision: 1 })
  assert.deepEqual(projectFrame(off, timeout.reconnect), { ...initial, devices: undefined, streamRevision: 1 })
  const recovered = updateCommand(timeout.accepted, timeout.event.command)
  assert.equal(recovered.status, 'timed_out')
  assert.equal(updateCommand(recovered, timeout.accepted).status, 'timed_out')
})

test('duplicate events are ignored and a new snapshot sets the stream baseline', () => {
  const on = { states: { 'lamp-7': { power: success.event.state } }, streamRevision: 3 }
  assert.equal(projectFrame(on, { ...success.event, revision: 3 }), on)
  assert.deepEqual(projectFrame(on, {
    type: 'snapshot', revision: 2, state: { ...success.event.state, value: false },
  }), { ...on, devices: undefined, streamRevision: 2 })
})

test('confirmed values advance independently across devices and capabilities', () => {
  const power = { ...initialState, deviceId: 'ac-1' }
  const mode = { ...power, capability: 'mode', value: 'cool' }
  const started = projectFrame({ streamRevision: -1 }, {
    type: 'snapshot', revision: 0, state: initialState,
    devices: { 'ac-1': { states: [power, mode], capabilities: {} } },
  })
  const dry = { ...mode, value: 'dry', revision: 1, updatedAt: '2026-11-24T08:00:01.000Z' }
  const confirmed = projectFrame(started, { type: 'command.succeeded', revision: 1, state: dry })
  const timedOut = projectFrame(confirmed, { type: 'command.timed_out', revision: 2 })
  assert.deepEqual(timedOut.states, {
    'lamp-7': { power: initialState },
    'ac-1': { power, mode: dry },
  })
  const reconnected = projectFrame(timedOut, {
    type: 'snapshot', revision: 2, state: initialState,
    devices: { 'ac-1': { states: [power, dry], capabilities: {} } },
  })
  assert.deepEqual(reconnected.states, timedOut.states)
})

test('HTTP confirmation advances capability values without moving the stream cursor', () => {
  const on = projectReports(initial, [success.event.state])
  assert.equal(on.states['lamp-7'].power.value, true)
  assert.equal(on.streamRevision, 0)
  const newer = { ...success.event.state, value: false, revision: 2 }
  const off = projectFrame(on, { revision: 2, state: newer })
  assert.equal(projectReports(off, [success.event.state]), off)
})
