import test from 'node:test'
import assert from 'node:assert/strict'
import { filterEvents, historySeries, roomActions } from './dashboard/automation.mjs'

test('room presets only offer installed devices belonging to that room and preserve capability types', () => {
  const catalog = {
    vent: { room: 'bath', capabilities: { power: { valueType: 'boolean' }, speed: { valueType: 'integer', minimum: 1 } } },
    ac: { room: 'study', capabilities: { mode: { valueType: 'enum', choices: ['cool', 'fan'] } } },
    lamp: { room: 'bath', capabilities: { power: { valueType: 'boolean' } } },
  }
  const devices = [{ id: 'ac' }, { id: 'vent' }]
  assert.deepEqual(roomActions(catalog, devices, 'bath'), [
    { deviceId: 'vent', capability: 'power', value: true, delay: 0 },
    { deviceId: 'vent', capability: 'speed', value: 1, delay: 0 },
  ])
  assert.equal(roomActions(catalog, devices, '')[0].value, 'cool')
})

test('activity combines local calendar day, room, type, device and bilingual text search', () => {
  const time = new Date(2026, 11, 30, 0, 1).toISOString()
  const event = { time, room: 'study', deviceId: 'ac', type: 'command', message: '关闭', english: 'Power off' }
  const events = [event, { ...event, room: 'guest', actor: 'alex' }, { ...event, deviceId: 'fan' }, { ...event, type: 'scene' }]
  const filters = { day: '2026-12-30', room: 'study', device: 'ac', type: 'command', search: ' OFF ' }
  assert.deepEqual(filterEvents(events, filters), [event])
  assert.deepEqual(filterEvents(events, { ...filters, day: '2026-12-29' }), [])
  assert.deepEqual(filterEvents(events, { search: '关' }), events)
  assert.deepEqual(filterEvents(events, { search: ' AlEX ' }), [events[1]])
})

test('history draws only confirmed observations in chronological order, including off and zero', () => {
  const event = { capability: 'power', status: 'succeeded', time: '2026-12-30T12:00:00Z', value: false }
  const events = [
    event,
    { ...event, status: 'timed_out', value: true },
    { ...event, capability: 'brightness', value: 50 },
    { ...event, time: '2026-12-30T11:00:00Z', value: true },
  ]
  assert.deepEqual(historySeries(events, 'power'), [
    { time: '2026-12-30T11:00:00Z', value: 1 }, { time: event.time, value: 0 },
  ])
  assert.deepEqual(historySeries([{ ...event, capability: 'opening', value: 0 }], 'opening'), [{ time: event.time, value: 0 }])
})
