import {useMemo, useRef} from 'react'
import {useFrame} from '@react-three/fiber'
import {MathUtils} from 'three'
import {parts, Structure} from './estate-geometry'

const stone = '#9d8b79'
const trim = '#706254'
const metal = '#34343a'
const cedar = '#9b6b4d'
const pool = {x:10.25, z:-5.35, w:6.3, d:3.10}
const gate = {x:5.52, z:12.19, travel:1.78}

function grounds() {
  const {groups, box, post, leaf} = parts()
  box('#65594e', 7.55,-.525,-5.62,22.9,.47,5.38)
  box('#756857', 7.55,-.235,-5.62,22.9,.15,5.38)
  box('#514c4b',7.55,-.78,-5.62,22.62,.095,5.38)

  // The opening and its sliding panel sit on the footpath, west of the driveway.
  box(stone,7.55,.22,-8.12,22.55,.76,.22)
  for (const x of [-3.72,18.72]) box(stone,x,.22,.98,.24,.76,18.36)
  for (const [x,w] of [[.47,4.32],[3.66,1.62],[7.57,2.22]]) {
    box(stone,x,.15,gate.z,w,.62,.18)
    box(trim,x,.48,gate.z,w,.07,.26)
  }
  for (const x of [4.53,6.5]) {
    box(trim,x,.35,gate.z,.22,1.03,.28)
    box(metal,x,.897,gate.z,.27,.064,.31)
  }
  box(metal,4.64,-.035,gate.z+.09,3.68,.033,.046)

  // Stone pool coping, raised timber surround, and a low-level seating step.
  box(trim,pool.x,-.15,pool.z,8.1,.19,4.68)
  for (let i = 0; i < 19; i++) box(i % 3 ? cedar : '#82614e',pool.x,-.041,-7.51 + i * .236,8.06,.026,.21)
  box('#243e4b',pool.x,.07,pool.z,pool.w,.28,pool.d)
  for (const z of [pool.z - pool.d / 2,pool.z + pool.d / 2]) box(stone,pool.x,.247,z,pool.w+.3,.23,.26)
  for (const x of [pool.x - pool.w / 2,pool.x + pool.w / 2]) box(stone,x,.247,pool.z,.26,.23,pool.d-.25)
  for (let i = 0; i < 3; i++) box('#aab7b7',pool.x+2.51-i*.28,.302-i*.046,pool.z-1.03,.25,.08,.82)
  for (const x of [9.32,15.76,17]) {
    box(trim,x,.002,-2.45,.92,.12,.73)
    box('#c7af98',x,.065,-2.45,.92,.021,.73)
  }

  // The rear terrace leaves a walk between the house, pergola and pool.
  box(trim,2.99,-.096,-4.53,5.34,.15,4.61)
  for (const x of [.61,5.38]) {
    for (const z of [-6.53,-2.47]) box(metal,x,1.12,z,.154,2.46,.154)
    box(cedar,x,2.38,-4.5,.22,.184,4.35)
  }
  for (let i = 0; i < 12; i++) box(cedar,2.99,2.5,-6.56+i*.377,5.13,.126,.11)
  box('#85776f',2.81,.32,-4.39,1.68,.11,.83)
  for (const x of [2.08,3.54]) box(metal,x,.13,-4.39,.12,.39,.58)
  for (const z of [-5.37,-3.41]) {
    box(metal,2.81,.15,z,1.81,.38,.44)
    box('#b7a6a0',2.81,.345,z,1.81,.14,.44)
  }

  // A closed display grill and a small temperature probe.
  box(metal,4.64,.41,-5.8,.94,.92,.66)
  box('#6d6c73',4.64,.95,-5.8,1.04,.19,.72)
  box(trim,4.64,.966,-6.18,.48,.04,.055)
  post('#cfb6ac',4.95,1.1,-5.67,.03,.15,.03)
  box('#57515a',4.95,1.176,-5.67,.12,.07,.11)

  for (const x of [14.63,16.48,18.02]) {
    box(stone,x,.01,-6.34,1.24,.37,2.54)
    box('#433a37',x,.2,-6.34,1.13,.044,2.41)
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4
      leaf(['#88716d','#716374','#a38879'][i%3],x+Math.sin(a)*.38,.31+(i%4)*.065,-7.29+i*.163,.42,.48,.43,a,0,a)
    }
  }
  return groups
}

function FootpathGate({open, motion}) {
  const gateLeaf = useRef(null)
  const target = gate.x - (open ? gate.travel : 0)
  const gateParts = useMemo(() => {
    const {groups, box} = parts()
    for (const y of [.08,.759]) box(metal,0,y,0,1.77,.057,.077)
    for (let i = 0; i < 12; i++) box(i%4 ? cedar : '#ad8064',-.82+i*.149,.416,0,.105,.73,.052)
    return groups
  }, [])
  useFrame((_, delta) => {
    if (gateLeaf.current) gateLeaf.current.position.x = MathUtils.damp(gateLeaf.current.position.x,target,6,delta)
  })
  return <group ref={gateLeaf} position={[motion ? gate.x : target,0,gate.z+.09]}>
    <Structure groups={gateParts}/>
  </group>
}

function Water({lit, running, motion}) {
  const ripples = useRef(null)
  useFrame(({clock}) => {
    if (!ripples.current || !motion || !running) return
    ripples.current.position.x = Math.sin(clock.elapsedTime * .9) * .075
    ripples.current.scale.x = 1 + Math.sin(clock.elapsedTime * 1.5) * .055
  })
  return <group position={[pool.x,.274,pool.z]}>
    <mesh rotation={[-Math.PI/2,0,0]} receiveShadow>
      <planeGeometry args={[pool.w-.26,pool.d-.26]}/>
      <meshStandardMaterial color={lit?'#6bbed5':'#477685'} emissive="#317eac"
        emissiveIntensity={lit?.65:.12} metalness={.32} roughness={.26}/>
    </mesh>
    <group ref={ripples}>
      {Array.from({length:9}, (_,i) => <mesh key={i}
        position={[(i%5-2)*.82 + .2*Math.sin(i),.003,(-1+i*.25)]} rotation={[-Math.PI/2,0,Math.sin(i)*.21]}>
        <planeGeometry args={[.59 + (i%4)*.24,.012]}/>
        <meshBasicMaterial color={lit?'#c4ecf0':'#7ea6b3'} transparent opacity={running?.7:.33}/>
      </mesh>)}
    </group>
    {lit && <pointLight position={[0,.22,0]} color="#74bcd9" distance={4} intensity={10}/>}
  </group>
}

export function OutdoorScene({outdoor, motion}) {
  const groundsParts = useMemo(grounds, [])
  return <>
    <Structure groups={groundsParts}/>
    <FootpathGate open={outdoor.gate} motion={motion}/>
    <Water lit={outdoor.poolLights} running={outdoor.pump} motion={motion}/>
    {outdoor.shade && <mesh position={[2.99,2.39,-4.5]} castShadow receiveShadow>
      <boxGeometry args={[4.56,.035,3.83]}/>
      <meshStandardMaterial color="#c6ab98" roughness={.98}/>
    </mesh>}
    {[.85,5.13].map(x => <group key={x} position={[x,2.355,-4.5]}>
      <mesh><boxGeometry args={[.075,.058,3.67]}/>
        <meshBasicMaterial color={outdoor.patioLights?'#ffc189':'#40322c'}/></mesh>
      {outdoor.patioLights && <pointLight position={[0,-.16,0]} color="#ffb276" distance={4} intensity={9}/>}
    </group>)}
    {outdoor.irrigationUntil !== null && [14.63,16.48,18.02].map(x => <mesh key={x} position={[x,.59,-6.34]}>
      <sphereGeometry args={[.31,12,8,0,Math.PI * 2,0,Math.PI / 2]}/>
      <meshBasicMaterial color="#b2d6eb" transparent opacity={.29} depthWrite={false} wireframe/>
    </mesh>)}
  </>
}
