import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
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
  box('#822929',0,.744,-2.187,1.53,.088,.043)
  box('#ef605b',0,.748,-2.211,1.47,.027,.012)
  box(ink,0,.415,-2.184,1.36,.114,.080)
  box(chrome,0,.292,-2.171,1.10,.051,.08)
  box('#d6d4cc',0,.471,-2.23,.37,.102,.021)
  for (const side of [-1,1]) box('#922e2f',side*.57,.315,-2.188,.16,.037,.04)
  for (const side of [-1,1]) {
    box(pearl,side*.753,1.214,.699,.079,.04,1.17,.53)
    box(ink,side*.828,1.2,-.29,.043,.55,.09,0,0,side*.074)
    box(pearl,side*.996,1.027,.812,.223,.103,.144)
    box(ink,side*.947,.266,0,.039,.07,2.33)
    for (const z of [-.93,.07]) box(ink,side*.94,.782,z,.026,.045,.19)
  }
  return groups
}

function wheel() {
  const { groups, box, post } = parts()
  post('#1c2428',0,0,0,.72,.239,.72,0,0,Math.PI/2)
  for (const side of [-1,1]) {
    post(chrome,side*.121,0,0,.504,.026,.504,0,0,Math.PI/2)
    post(ink,side*.137,0,0,.427,.027,.427,0,0,Math.PI/2)
    for (let i = 0; i < 5; i++) box(chrome,side*.152,0,0,.014,.044,.48,i*Math.PI/5)
  }
  return groups
}

function Vehicle({ moving, spin }) {
  const groups = useMemo(trim, [])
  const rims = useMemo(wheel, [])
  const wheels = useRef([])
  useFrame(() => {
    for (const wheel of wheels.current) {
      if (wheel) wheel.rotation.x = spin.current
    }
  })
  return <>
    <Shell geometry={body} paint={pearl} />
    <Shell geometry={windshield} paint="#243f52" />
    <Structure groups={groups} />
    {[-.905,.905].flatMap(x => [-1.39,1.38].map((z,i) =>
      <group key={x+':'+z} ref={node => { wheels.current[x < 0 ? i : i + 2] = node }}
        position={[x,.36,z]}><Structure groups={rims} /></group>))}
    {[-1,1].map(side => <group key={side} position={[side*.501,.616,2.218]}>
      <mesh>
        <boxGeometry args={[.431,.042,.036]} />
        <meshBasicMaterial color={moving ? '#fff8d6' : '#b8dfe8'} />
      </mesh>
      {moving && <pointLight position={[0,-.21,.32]} color="#fff3c2" intensity={5} distance={3.5}/>}
    </group>)}
  </>
}

function Charger({ connected, charging }) {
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
      <meshBasicMaterial color={charging ? '#efb991' : connected ? '#bac9dd' : '#717782'} />
    </mesh>
    <mesh>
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

const parkingZ = 5.36, turningZ = 10.98, radius = 2.52
const straight = turningZ - parkingZ, arc = radius * Math.PI / 2
const roadZ = turningZ + radius, bayX = 13.6, roadEndX = 24

function drive(car, phase, fraction) {
  let x = bayX, z = parkingZ, yaw = Math.PI, rotation = 0
  if (phase === 'away' || phase === 'pulling-away') {
    const from = bayX - radius
    const distance = (phase === 'away' ? 1 : fraction) * (roadEndX - from)
    x = from + distance
    z = roadZ
    yaw = Math.PI / 2
    rotation = distance - straight - arc
  } else if (phase === 'arriving' || phase === 'reversing') {
    const arriving = phase === 'arriving'
    const road = roadEndX - bayX - radius
    const distance = arriving ? (1-fraction) * (straight + arc + road) : fraction * (straight + arc)
    const angle = MathUtils.clamp((distance - straight) / radius, 0, Math.PI/2)
    const offset = radius * (1-Math.cos(angle))
    x += arriving ? offset + Math.max(0,distance-straight-arc) : -offset
    z += Math.min(distance,straight) + radius*Math.sin(angle)
    yaw += arriving ? angle : -angle
    rotation = arriving ? straight + arc + road - distance : -distance
  }
  car.visible = phase !== 'away'
  car.position.set(x, -.045 - .124*MathUtils.smoothstep(z,11.45,roadZ), z)
  car.rotation.y = yaw
  return rotation / .36
}

export function Garage({ garage, motion, onGarage }) {
  const groups = useMemo(shutter, [])
  const panels = useRef([]), car = useRef(), spin = useRef(0)
  const phase = garage.vehiclePhase || (garage.parked ? 'parked' : 'away')
  const progress = garage.vehicleProgress || 0
  const travel = useRef({ phase, progress })
  const invalidate = useThree(state=>state.invalidate)
  useEffect(() => {
    if (!motion) invalidate()
  }, [invalidate, motion, phase, progress, garage.position, garage.vehiclePaused])
  useFrame((_, delta) => {
    panels.current.forEach((panel, index) => {
      if (!panel) return
      const [y,z,angle] = doorPosition(index, (garage.position || 0)*2.65)
      panel.position.set(bayX,y,z)
      panel.rotation.x = angle
    })
    if (!motion || phase !== travel.current.phase || garage.vehiclePaused) {
      travel.current = { phase, progress }
    } else {
      travel.current.progress = MathUtils.damp(travel.current.progress, progress, 18, delta)
    }
    spin.current = drive(car.current, phase, travel.current.progress)
  })
  const moving = phase !== 'parked' && phase !== 'away' && !garage.vehiclePaused
  return <>
    {Array.from({ length: 6 }, (_, index) =>
      <group key={index} ref={node => { panels.current[index] = node }}>
        <Structure groups={groups} />
      </group>)}
    <group ref={car}><Vehicle moving={moving} spin={spin} /></group>
    <Charger connected={garage.connected} charging={garage.charging} />
    <pointLight position={[13.6,2.12,7.68]} color="#ffdab0" distance={6} intensity={garage.position ? 12 : 4} />
    {garage.obstructed && <mesh castShadow position={[13.02,.207,8.48]}>
      <boxGeometry args={[.58,.49,.49]} />
      <meshStandardMaterial color="#eb9a46" />
    </mesh>}
    {onGarage && <mesh position={[13.6,1.18,8.47]} onClick={event => {
      event.stopPropagation()
      if (event.delta <= 4) onGarage?.()
    }}>
      <planeGeometry args={[4.18,2.48]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} />
    </mesh>}
  </>
}
