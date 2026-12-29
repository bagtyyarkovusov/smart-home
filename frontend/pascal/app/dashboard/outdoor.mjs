export const pumpMinutes = [5, 15, 30]
const switches = ['gate', 'poolLights', 'patioLights', 'shade', 'probe']

export function newOutdoor() {
  return {
    gate:false, poolLights:false, patioLights:false, shade:false, probe:false,
    pump:false, pumpUntil:null, irrigationUntil:null, scene:null,
  }
}

export function updateOutdoor(state, {type, now, minutes, scene}) {
  const pumpDone = state.pumpUntil !== null && now >= state.pumpUntil
  const watered = state.irrigationUntil !== null && now >= state.irrigationUntil
  let next = state
  if (pumpDone) next = {...next, pump:false, pumpUntil:null}
  if (watered) next = {...next, irrigationUntil:null}
  if (switches.includes(type)) return {...next, [type]:!next[type]}
  if (type === 'pump') return {...next, pump:!next.pump, pumpUntil:null}
  if (type === 'pumpTimer' && pumpMinutes.includes(minutes)) {
    return {...next, pump:true, pumpUntil:now + minutes * 60_000}
  }
  if (type === 'irrigation') {
    return {...next, irrigationUntil:next.irrigationUntil === null ? now + 300_000 : null}
  }
  if (type !== 'scene') return next
  if (scene === 'swim') {
    return {...next, scene, poolLights:false, patioLights:false, shade:true, pump:true, pumpUntil:now + 900_000}
  }
  if (scene === 'terrace') {
    return {...next, scene, poolLights:true, patioLights:true, shade:false}
  }
  if (scene === 'garden') return {...next, scene, irrigationUntil:now + 300_000}
  return next
}
