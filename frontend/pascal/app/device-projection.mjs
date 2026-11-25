// Device revisions and stream revisions differ when a command times out.
export function projectFrame(current, frame) {
  const snapshot = frame.type === 'snapshot'
  if (!snapshot && frame.revision <= current.streamRevision) return current
  const states = { ...current.states }
  const reports = snapshot
    ? [...Object.values(frame.devices ?? {}).flatMap(({ states }) => states), frame.state]
    : [frame.state]
  for (const state of reports) {
    if (!state) continue
    const { deviceId, capability, revision } = state
    const previous = states[deviceId]?.[capability]
    if (!previous || revision > previous.revision) {
      states[deviceId] = { ...states[deviceId], [capability]: state }
    }
  }
  return { states, devices: frame.devices ?? current.devices, streamRevision: frame.revision }
}

export function updateCommand(current, incoming) {
  if (current?.requestId !== incoming.requestId || current.status !== 'pending') return current
  return incoming
}
