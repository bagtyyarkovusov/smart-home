import { useLayoutEffect, useRef } from 'react'
import { Color, Object3D } from 'three'

// Batch the repeated building elements by finish, including trim and individual leaves.
export function parts() {
  const groups = {}
  function shape(type) {
    groups[type] = []
    return (color, x, y, z, width, height, depth, rx = 0, ry = 0, rz = 0) =>
      groups[type].push({ color, x, y, z, width, height, depth, rx, ry, rz })
  }
  return { groups, box: shape('solid'), pane: shape('glass'), metal: shape('metal'), bulb: shape('lighting'),
    leaf: shape('foliage'), post: shape('round'), shade: shape('shade'), rail: shape('rail'), spill: shape('spill') }
}

function Batch({ type, pieces, night, lightsOn }) {
  const mesh = useRef()
  useLayoutEffect(() => {
    const batch = mesh.current, transform = new Object3D(), color = new Color()
    pieces.forEach(({ color: tint, x, y, z, width, height, depth, rx, ry, rz }, index) => {
      transform.position.set(x, y, z)
      transform.scale.set(width, height, depth)
      transform.rotation.set(rx, ry, rz)
      transform.updateMatrix()
      batch.setMatrixAt(index, transform.matrix)
      batch.setColorAt(index, color.set(tint))
    })
    batch.instanceColor.needsUpdate = batch.instanceMatrix.needsUpdate = true
    batch.computeBoundingSphere()
  }, [pieces])
  const translucent = type === 'glass' || type === 'rail'
  const opaque = !translucent && type !== 'shade' && type !== 'spill'
  return <instancedMesh ref={mesh} args={[null, null, pieces.length]} receiveShadow={opaque} castShadow={opaque && type !== 'lighting'}>
    {type === 'foliage' ? <icosahedronGeometry args={[.5, 0]} /> :
      type === 'round' || type === 'shade' || type === 'spill' ? <cylinderGeometry args={[.47,.5,1,14]} /> : <boxGeometry />}
    {translucent ? <meshStandardMaterial roughness={.15} transparent depthWrite={false}
      opacity={type === 'rail' ? .22 : .16 + night * .10} emissive="#ff902c" emissiveIntensity={lightsOn && type === 'glass' ? night * .94 : 0} /> :
      type === 'spill' ? <meshBasicMaterial transparent opacity={night * .08} depthWrite={false} /> :
      type === 'shade' ? <meshBasicMaterial transparent opacity={.23} depthWrite={false} /> :
      <meshStandardMaterial roughness={type === 'metal' ? .32 : .78} metalness={type === 'metal' ? .36 : 0} emissive="#ffb453" emissiveIntensity={type === 'lighting' ? night * 2 : 0} />}
  </instancedMesh>
}

export function Structure({ groups, night = 0, lightsOn = false }) {
  return Object.entries(groups).map(([type, pieces]) => pieces.length > 0 &&
    <Batch key={type} {...{ type, pieces, night, lightsOn }} />)
}
