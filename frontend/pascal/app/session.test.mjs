import {test} from 'node:test'
import assert from 'node:assert/strict'
import {api, apiFetch, request} from './client.mjs'

test('a delayed unauthorized save cannot expire a newer sign-in', async t => {
  const responses = []
  const events = []
  globalThis.window = {dispatchEvent:event=>events.push(event.type)}
  t.after(()=>{delete globalThis.window})
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve=>responses.push(resolve)))
  const save = () => apiFetch(api + '/api/layouts/week-13/pascal', {method:'PUT'})
  const stale = save()
  const signIn = request('/api/session', {method:'POST', body:{}})
  responses[1](Response.json({authenticated:true}))
  await signIn
  responses[0](new Response(null,{status:401}))
  assert.equal((await stale).status,401)
  assert.deepEqual(events,[])
  const previousTabSave = save()
  const refresh = request('/api/session')
  responses[3](Response.json({authenticated:true}))
  await refresh
  responses[2](new Response(null,{status:401}))
  await previousTabSave
  assert.deepEqual(events,[])
  const current = save()
  responses[4](new Response(null,{status:401}))
  await current
  assert.deepEqual(events,['haven-login'])
})
