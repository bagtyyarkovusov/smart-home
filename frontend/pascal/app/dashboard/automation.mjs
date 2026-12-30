export function visiblePreset(scene, admin) {
  return admin || !scene.actions.some(action=>action.capability==='occupied')
}

// Use the server's typed capabilities but only offer devices installed in this plan.
export function roomActions(catalog, devices, room, admin = true) {
  return devices.flatMap(({ id }) => {
    const entry = catalog[id]
    if (!entry || (room && entry.room !== room)) return []
    return Object.entries(entry.capabilities).filter(([key]) => admin || key !== 'occupied').map(([capability, spec]) => ({
      deviceId: id, capability, delay: 0,
      value: spec.valueType === 'boolean' ? true : spec.choices?.[0] ?? spec.minimum ?? 0,
    }))
  })
}

function localDay(time) {
  const date = new Date(time)
  const two = (n) => String(n).padStart(2, '0')
  return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-')
}

export function filterEvents(events, { day, room, device, type, search }) {
  const needle = search?.trim().toLowerCase()
  return events.filter((e) =>
    (!room || room === e.room) && (!device || device === e.deviceId) &&
    (!type || type === e.type) && (!day || localDay(e.time) === day) &&
    (!needle || [e.actor, e.message, e.english, e.status, e.deviceId, e.requestId]
      .some((field) => field?.toLowerCase().includes(needle))),
  )
}

export function historySeries(events, capability, choices) {
  return events
    .filter((e) => e.capability === capability && e.status === 'succeeded')
    .map(({ time, value }) => ({ time, value: choices ? choices.indexOf(value) : Number(value) }))
    .filter(({ value }) => Number.isFinite(value) && (!choices || value >= 0))
    .reverse()
}
