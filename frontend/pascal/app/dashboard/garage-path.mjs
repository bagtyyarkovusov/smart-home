export const garageBay = { x: 13.6, z: 5.36 }
export const carriageway = { west: -3.9, east: 26.5, near: 12.6, far: 17.3 }
export const drivewayApron = { west: 8.75, east: 18.7, near: 11.35, far: 15.65 }

const radius = 2.52, roadZ = 13.8, eastExit = 24.1
const turningZ = roadZ - radius
const straight = turningZ - garageBay.z, arc = radius * Math.PI / 2

export function vehiclePose(phase, fraction) {
  if (phase === 'away' || phase === 'pulling-away') {
    const from = garageBay.x - radius
    const forward = (phase === 'away' ? 1 : fraction) * (eastExit - from)
    return { x: from + forward, z: roadZ, yaw: Math.PI / 2, distance: forward - straight - arc }
  }
  if (phase === 'parked') return { ...garageBay, yaw: Math.PI, distance: 0 }

  const arriving = phase === 'arriving'
  const road = eastExit - garageBay.x - radius
  const approach = straight + arc + road
  const fromBay = arriving ? (1 - fraction) * approach : fraction * (straight + arc)
  const angle = Math.max(0, Math.min(Math.PI / 2, (fromBay - straight) / radius))
  const offset = radius * (1 - Math.cos(angle))
  return {
    x: garageBay.x + (arriving ? offset + Math.max(0, fromBay - straight - arc) : -offset),
    z: garageBay.z + Math.min(fromBay, straight) + radius * Math.sin(angle),
    yaw: Math.PI + (arriving ? angle : -angle),
    distance: -fromBay,
  }
}
