import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, MathUtils, Vector3 } from 'three'
import { parts, Structure } from './estate-geometry'

const ink = '#1d2630', chrome = '#b8c7cd', pearl = '#e5edee'

// Loft a closed shell through transverse sections from the tail to the nose.
function coachwork(sections) {
  const positions = [], indices = []
  sections.forEach(([z, width, base, height, crown], i) => {
    const first = i * 8
    for (const [x,y] of [[-1,.24],[-.98,.77],[-crown,1],[crown,1],[.98,.77],[1,.24],[.91,0],[-.91,0]]) {
      positions.push(x * width, base + y * (height - base), z)
    }
    for (let j = 0; j < 8; j++) {
      const a = first + j, b = first + (j + 1) % 8
      if (i) indices.push(a-8,a,b, a-8,b,b-8)
      if (j > 0 && j < 7) {
        if (i === 0) indices.push(first,a,b)
        if (i === sections.length - 1) indices.push(first,b,a)
      }
    }
  })
  const shape = new BufferGeometry()
  shape.setAttribute('position', new BufferAttribute(new Float32Array(positions),3))
  shape.setIndex(indices)
  shape.computeVertexNormals()
  return { vertices: shape.attributes.position.array, normals: shape.attributes.normal.array, indices: shape.index.array }
}

const body = coachwork([
  [-2.18,.77,.25,.87,.9],[-1.98,.92,.16,1.02,.82],[-1.36,.96,.16,1.02,.83],
  [.5,.94,.16,.94,.86],[1.32,.97,.16,.92,.82],[1.96,.91,.19,.83,.88],[2.19,.76,.24,.69,.86],
])
const windshield = coachwork([
  [-1.84,.83,.94,1.02,.88],[-.95,.84,.92,1.49,.8],[-.52,.84,.92,1.55,.8],
  [.22,.85,.88,1.52,.8],[1.26,.85,.87,.94,.89],
])

function Shell({ geometry, paint }) {
  return <mesh castShadow receiveShadow>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[geometry.vertices,3]} />
      <bufferAttribute attach="attributes-normal" args={[geometry.normals,3]} />
      <bufferAttribute attach="index" args={[geometry.indices,1]} />
    </bufferGeometry>
    <meshStandardMaterial color={paint} roughness={.29} metalness={.23} />
  </mesh>
}

function trim() {
  const { groups, box, post, shade } = parts()
  shade('#10151f',0,.006,0,2.29,.006,4.91)
  box(ink,0,.334,2.184,1.17,.12,.08)
  box(pearl,0,.475,2.208,.49,.113,.026)
  box(ink,0,.614,2.186,1.47,.095,.038)
  box(chrome,0,.222,2.145,1.32,.036,.096)
  box('#d9453b',0,.738,-2.187,1.51,.085,.035)
  for (const side of [-1,1]) {
    for (const z of [-1.39,1.38]) {
      post('#1c2428',side*.905,.36,z,.72,.239,.72,0,0,Math.PI/2)
      post(chrome,side*1.026,.36,z,.504,.026,.504,0,0,Math.PI/2)
      post(ink,side*1.042,.36,z,.427,.027,.427,0,0,Math.PI/2)
      for (let i = 0; i < 5; i++) box(chrome,side*1.057,.36,z,.014,.044,.48,i*Math.PI/5)
    }
    box(pearl,side*.753,1.214,.699,.079,.04,1.17,.53)
    box(ink,side*.828,1.2,-.29,.043,.55,.09,0,0,side*.074)
    box(pearl,side*.996,1.027,.812,.223,.103,.144)
    box(ink,side*.947,.266,0,.039,.07,2.33)
    for (const z of [-.93,.07]) box(ink,side*.94,.782,z,.026,.045,.19)
  }
  return groups
}

function Vehicle({ moving }) {
  const groups = useMemo(trim, [])
  return <>
    <Shell geometry={body} paint={pearl} />
    <Shell geometry={windshield} paint="#243f52" />
    <Structure groups={groups} />
    {[-1,1].map(side => <mesh key={side} position={[side*.501,.616,2.218]}>
      <boxGeometry args={[.431,.042,.036]} />
      <meshBasicMaterial color={moving ? '#fff8d6' : '#b8dfe8'} />
    </mesh>)}
  </>
}

function Charger({ connected, distance }) {
  const cable = useRef()
  useFrame(() => {
    cable.current.visible = !connected || distance.current === 0
  })
  const groups = useMemo(() => {
    const { groups, box } = parts()
    box(ink,15.194,.724,7.53,.26,1.52,.24)
    box(pearl,15.19,1.36,7.55,.438,.69,.326)
    box(ink,15.19,1.395,7.722,.345,.47,.044)
    box(chrome,15.19,1.29,7.748,.152,.043,.012)
    return groups
  }, [])
  const lead = useMemo(() => new CatmullRomCurve3((connected ?
    [[15.19,1.07,7.693],[15.01,.37,7.47],[14.78,.23,7.1],[14.69,.76,6.68],[14.51,.81,6.58]] :
    [[15.19,1.07,7.693],[14.98,.53,7.71],[15.23,.36,7.76],[15.42,.73,7.77],[15.34,1.18,7.72]]
  ).map(point => new Vector3(...point))), [connected])
  return <>
    <Structure groups={groups} />
    <mesh position={[15.19,1.47,7.748]}>
      <boxGeometry args={[.24,.101,.03]} />
      <meshBasicMaterial color={connected ? '#6bffc4' : '#6aa6d0'} />
    </mesh>
    <mesh ref={cable}>
      <tubeGeometry args={[lead,32,.025,8,false]} />
      <meshStandardMaterial color={ink} />
    </mesh>
  </>
}

function shutter() {
  const { groups, box } = parts()
  box(ink,0,0,0,3.81,.397,.105)
  for (let i = -1; i < 2; i++) box(i ? '#996242' : '#ae7955',0,i*.13,.056,3.73,.112,.033)
  return groups
}

// Track the segmented door around its header, then drive out onto the road.
function doorPosition(panel, travel) {
  const y = (panel + .5) * .397 + travel - .045
  const angle = MathUtils.clamp((y - 2.08) / .248, 0, Math.PI/2)
  return [Math.min(y,2.08)+.248*Math.sin(angle), 8.12-.248*(1-Math.cos(angle))-Math.max(0,y-2.47), -angle]
}

function drive(car, distance) {
  const angle = MathUtils.clamp((distance - 6.1) / 3.4,0,Math.PI/2)
  const x = 13.6 - 3.4*(1-Math.cos(angle)) - Math.max(0,distance-6.1-3.4*Math.PI/2)
  const z = 5.36 + Math.min(distance,6.1) + 3.4*Math.sin(angle)
  car.visible = x > -6.21
  car.position.set(x, -.045 - .124*MathUtils.smoothstep(z,12.36,14.49), z)
  car.rotation.y = -angle
}

export function Garage({ garage, motion, onGarage }) {
  const groups = useMemo(shutter, [])
  const panels = useRef([]), car = useRef()
  const opening = useRef((garage.position || 0)*2.65)
  const distance = useRef(garage.parked ? 0 : 28)
  useFrame((_, delta) => {
    const movingThrough = garage.parked ? distance.current > 0 : distance.current < 5.6
    const target = (motion && movingThrough) ? 2.65 : (garage.position || 0)*2.65
    opening.current = motion ? MathUtils.damp(opening.current, target, 5, delta) : target
    panels.current.forEach((panel, index) => {
      const [y,z,angle] = doorPosition(index, opening.current)
      panel.position.set(13.6,y,z)
      panel.rotation.x = angle
    })
    if (!motion) distance.current = garage.parked ? 0 : 28
    else if (opening.current > 2.01 || (distance.current >= 5.6 && !garage.parked)) {
      distance.current = MathUtils.clamp(distance.current + (garage.parked ? -1 : 1)*delta*6.8, 0, 28)
    }
    drive(car.current, distance.current)
  })
  return <>
    {Array.from({ length: 6 }, (_, index) =>
      <group key={index} ref={node => { panels.current[index] = node }}>
        <Structure groups={groups} />
      </group>)}
    <group ref={car}><Vehicle moving={!garage.parked} /></group>
    <Charger connected={garage.parked && garage.charging} distance={distance} />
    <pointLight position={[13.6,2,7.68]} color="#ffdab0" distance={5} intensity={garage.open ? 12 : 0} />
    {garage.obstructed && <mesh castShadow position={[13.02,.207,8.48]}>
      <boxGeometry args={[.58,.49,.49]} />
      <meshStandardMaterial color="#eb9a46" />
    </mesh>}
    <mesh position={[13.6,1.18,8.47]} onClick={event => {
      event.stopPropagation()
      if (event.delta <= 4) onGarage()
    }}>
      <planeGeometry args={[4.18,2.48]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} />
    </mesh>
  </>
}
