const facadeZ = 8.2

export const balcony = {
  id: 'balcony', name: '阳台', english: 'Balcony',
  x: -.42, z: facadeZ, w: 12.24, d: 2.02, elevation: 2.85,
  door: { x: 1.8, width: 1.14, height: 2.28 },
  cafe: { x: 6.55, z: 9.41 },
  planters: [{ x: .01, z: 9.74, w: .50 }, { x: 3.78, z: 9.83, w: 1.6 }, { x: 10.56, z: 9.83, w: 1.86 }],
}

export const balconyLight = [8.30, 1.83, facadeZ + .09]
export const balconyShade = {
  position: [balcony.cafe.x, 2.43, facadeZ + .07], width: 2.74, height: 1.52, angle: 0,
}

export function balconyDoorWall(wall) {
  return wall.id === 'wall_dashboard_7' && wall.start[1] === facadeZ && wall.end[1] === facadeZ
}
