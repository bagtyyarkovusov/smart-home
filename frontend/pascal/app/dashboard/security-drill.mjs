export const entryDelay = 12_000
export const modes = ['disarmed', 'home', 'away', 'night']
export const sensors = ['door', 'window', 'motion']

export function newDrill() {
  return {
    mode:'disarmed', phase:'ready', deadline:null, source:null,
    sensors:{door:false, window:false, motion:false},
    locked:false, lights:false, log:[],
  }
}

const monitors = (mode, sensor) => mode !== 'disarmed' && (mode !== 'home' || sensor !== 'motion')

function record(state, entry) {
  return {...state, log:[entry, ...state.log].slice(0, 24)}
}

export function updateDrill(state, {type, now, mode, sensor}) {
  if (type === 'reset') {
    return record({...newDrill(), log:state.log}, {type, now})
  }
  if (type === 'arm' && modes.includes(mode) && (state.phase === 'ready' || mode === 'disarmed')) {
    if (mode === state.mode) return state
    const source = sensors.find(sensor => state.sensors[sensor] && monitors(mode, sensor)) ?? null
    return record({
      ...state, mode, phase:source ? 'entry' : 'ready',
      deadline:source ? now + entryDelay : null, source,
      locked:mode !== 'disarmed', lights:mode === 'night',
    }, {type, now, mode})
  }
  if (state.phase === 'entry' && now >= state.deadline) {
    state = record({
      ...state, phase:'alert', deadline:null, locked:true, lights:true,
    }, {type:'alert', now:state.deadline, sensor:state.source})
  }
  if (type === 'lock' && state.mode === 'disarmed') return {...state, locked:!state.locked}
  if (type === 'lights' && state.phase === 'ready') return {...state, lights:!state.lights}
  if (type !== 'sensor' || !sensors.includes(sensor)) return state

  const active = !state.sensors[sensor]
  const next = record({...state, sensors:{...state.sensors, [sensor]:active}}, {type, now, sensor, active})
  if (!active || !monitors(state.mode, sensor) || state.phase !== 'ready') return next
  return {...next, phase:'entry', deadline:now + entryDelay, source:sensor}
}
