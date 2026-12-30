import { useEffect, useRef, useState } from 'react'
import { projectFrame, projectReports, updateCommand } from './device-projection.mjs'

import { api, apiFetch } from './client.mjs'
export { api }
const socketUrl = new URL('/api/ws?devices=all', api)
socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:'
const commandUrl = (id) => api + '/api/devices/' + id + '/commands'

export function useDevices(authenticated = true) {
  const projection = useRef({ states: {}, streamRevision: -1 })
  const [live, setLive] = useState(projection.current)
  const [feedback, setFeedback] = useState({})
  const [link, setLink] = useState('connecting')
  const [paused, setPaused] = useState(false)
  const [snapshot, setSnapshot] = useState(0)
  const inFlight = useRef(new Map())

  function show(id, patch) {
    setFeedback((current) => ({ ...current, [id]: { ...current[id], ...patch } }))
  }

  function receiveCommand(incoming) {
    const { deviceId, requestId, status } = incoming
    if (inFlight.current.get(deviceId)?.requestId !== requestId) return
    if (status !== 'pending') inFlight.current.delete(deviceId)
    setFeedback((current) => ({
      ...current,
      [deviceId]: { command: updateCommand(current[deviceId]?.command, incoming), error: '' },
    }))
  }

  async function receiveHttpCommand(incoming, pending) {
    const { deviceId } = pending
    if (inFlight.current.get(deviceId) !== pending) return
    if (incoming.status === 'succeeded') {
      const response = await apiFetch(`${api}/api/devices/${deviceId}/state?all=true`, {
        cache: 'no-store', signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw new Error('Confirmed state HTTP ' + response.status)
      const state = await response.json()
      if (inFlight.current.get(deviceId) !== pending) return
      const next = projectReports(projection.current, state.states ?? [state])
      projection.current = next
      setLive(next)
    }
    receiveCommand(incoming)
  }

  async function recover(pending) {
    if (!pending || inFlight.current.get(pending.deviceId) !== pending) return
    const { deviceId, requestId } = pending
    if (pending.submitting) {
      pending.recoverAfterSubmit = true
      return
    }
    if (!pending.accepted) {
      await submit(pending)
      return
    }
    try {
      const response = await apiFetch(commandUrl(deviceId) + '/' + encodeURIComponent(requestId), {
        cache: 'no-store', signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw new Error('Command lookup HTTP ' + response.status)
      await receiveHttpCommand(await response.json(), pending)
    } catch {
      if (inFlight.current.get(deviceId) === pending) {
        show(deviceId, { error: 'Could not check command status. Try checking again.' })
      }
    }
  }

  useEffect(() => {
    if (paused || !authenticated) {
      setLink('paused')
      return
    }

    let disposed = false
    let socket
    let reconnect
    function connect() {
      setLink('connecting')
      socket = new WebSocket(socketUrl)
      socket.onmessage = ({ data }) => {
        if (disposed) return
        const frame = JSON.parse(data)
        const next = projectFrame(projection.current, frame)
        if (next === projection.current) return
        projection.current = next
        setLive(next)
        if (frame.command) receiveCommand(frame.command)
        if (frame.type === 'snapshot') {
          setSnapshot((previous) => previous + 1)
          setLink('connected')
          for (const pending of inFlight.current.values()) void recover(pending)
        }
      }
      socket.onclose = event => {
        if (disposed) return
        setLink('disconnected')
        if (event.code === 1008) {
          window.dispatchEvent(new Event('haven-login'))
          return
        }
        reconnect = setTimeout(connect, 700)
      }
    }

    connect()
    return () => {
      disposed = true
      clearTimeout(reconnect)
      socket.close()
    }
  }, [paused, authenticated])

  function request(deviceId, capability, value) {
    if (inFlight.current.has(deviceId)) return
    const requestId = crypto.randomUUID()
    const pending = { deviceId, requestId, capability, value, accepted: false }
    inFlight.current.set(deviceId, pending)
    show(deviceId, { command: { requestId, status: 'pending' }, error: '' })
    void submit(pending)
  }

  async function submit(pending) {
    if (pending.submitting) return
    pending.submitting = true
    const { deviceId, requestId, capability, value } = pending
    try {
      const response = await apiFetch(commandUrl(deviceId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, capability, value }),
        signal: AbortSignal.timeout(5000),
      })
      if (inFlight.current.get(deviceId) !== pending) return
      if (response.status >= 400 && response.status < 500) {
        const { error, detail } = await response.json()
        if (inFlight.current.get(deviceId) !== pending) return
        inFlight.current.delete(deviceId)
        show(deviceId, { command: { requestId, status: 'rejected' }, error: error?.message || detail || 'Device command rejected.' })
        return
      }
      if (!response.ok) throw new Error('Command HTTP ' + response.status)
      const incoming = await response.json()
      pending.accepted = true
      await receiveHttpCommand(incoming, pending)
    } catch {
      if (inFlight.current.get(deviceId) === pending) {
        show(deviceId, { error: 'Could not confirm command acceptance. Check command status to retry.' })
      }
    } finally {
      pending.submitting = false
      const shouldRecover = pending.accepted || pending.recoverAfterSubmit
      pending.recoverAfterSubmit = false
      if (shouldRecover && inFlight.current.get(deviceId) === pending) void recover(pending)
    }
  }

  return {
    link, paused, setPaused, snapshot,
    device(id) {
      return {
        states: live.states[id], capabilities: live.devices?.[id]?.capabilities,
        ...feedback[id],
        request: (capability, value) => request(id, capability, value),
        checkCommandStatus: () => recover(inFlight.current.get(id)),
      }
    },
  }
}
