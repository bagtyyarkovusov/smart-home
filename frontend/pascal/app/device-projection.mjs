// Device revisions and stream revisions differ when a command times out.
export function projectFrame(current, frame) {
  const snapshot = frame.type === 'snapshot'
  if (snapshot && frame.scoped) current = { states: {}, streamRevision: -1 }
  if (!snapshot && frame.revision <= current.streamRevision) return current
  const reports = snapshot
    ? [...Object.values(frame.devices ?? {}).flatMap(({ states }) => states), frame.state]
    : [frame.state]
  return { ...projectReports(current, reports), devices: frame.devices ?? current.devices, streamRevision: frame.revision }
}

export function projectReports(current, reports) {
  let states = current.states
  for (const state of reports) {
    if (!state) continue
    const { deviceId, capability, revision } = state
    const previous = states?.[deviceId]?.[capability]
    if (!previous || revision > previous.revision) {
      if (states === current.states) states = { ...states }
      states[deviceId] = { ...states[deviceId], [capability]: state }
    }
  }
  return states === current.states ? current : { ...current, states }
}

export function updateCommand(current, incoming) {
  if (current?.requestId !== incoming.requestId || current.status !== 'pending') return current
  return incoming
}
