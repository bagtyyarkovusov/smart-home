import { RoundedBox } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'

const porcelain = '#f8f7f1'
const graphite = '#293548'

function Shell({ at, size, color, radius = .012, glow = false }) {
  return <RoundedBox position={at} args={size} radius={Math.min(radius, Math.min(...size)*.45)} smoothness={2} castShadow receiveShadow>
    <meshStandardMaterial color={color} emissive={glow ? color : '#000000'} roughness={.49} />
  </RoundedBox>
}

function Drum({ y, height, radius, bottom = radius, color, glow }) {
  return <mesh position={[0,y,0]} castShadow receiveShadow>
    <cylinderGeometry args={[radius,bottom,height,40]} />
    <meshStandardMaterial color={color} roughness={.44} emissive={glow ? color : '#000000'} />
  </mesh>
}

function Mist() {
  const group = useRef()
  useFrame(({clock}) => {
    group.current.children.forEach((puff,i) => {
      const t = (clock.elapsedTime*.63+i/9)%1
      puff.position.set(Math.sin(t*6)*t*.055, .545+t*.41, .02*t)
      puff.scale.setScalar(.012+.078*t)
      puff.material.opacity = .32*(1-t)
    })
  })
  return <group ref={group}>{Array.from({length:9},(_,i) =>
    <mesh key={i}><sphereGeometry args={[1,8,6]}/><meshBasicMaterial transparent depthWrite={false}/></mesh>)}</group>
}

function Humidifier({ active, motion }) {
  return <group rotation={[0,.98,0]}>
    <Drum y={.022} height={.044} radius={.139} color={graphite} />
    <Drum y={.122} height={.16} radius={.157} color={porcelain} />
    <Drum y={.252} height={.10} radius={.156} color={active ? '#5fc7ed' : '#7a98af'} />
    <Drum y={.402} height={.203} radius={.146} bottom={.157} color={porcelain} />
    <Drum y={.513} height={.023} radius={.129} bottom={.146} color="#dedfdc" />
    <Drum y={.528} height={.009} radius={.051} color={graphite} />
    <Shell at={[0,.392,.152]} size={[.048,.084,.011]} color={graphite} />
    <Shell at={[0,.405,.159]} size={[.024,.013,.005]} color={active ? '#4fdaff' : '#86939d'} glow={active} />
    {active && motion && <Mist />}
  </group>
}

function AirUnit({ heater, active }) {
  const accent = heater ? '#ff8646' : '#4fc9fc'
  return <group rotation={[0,heater ? -.9 : .52,0]}>
    <Shell at={[0,.033,0]} size={[.343,.066,.226]} color={graphite}/>
    <Shell at={[0,.324,0]} size={[.402,.56,.291]} radius={.049} color={heater ? '#b2bac2' : porcelain}/>
    <Shell at={[0,.594,0]} size={[.306,.028,.164]} color={graphite}/>
    {[-2,-1,0,1,2].map(i=><Shell key={i} at={[0,.61,i*.03]} size={[.267,.009,.012]} color="#78848e"/>)}
    <Shell at={[0,.497,.146]} size={[.125,.051,.012]} color={graphite}/>
    <Shell at={[0,.497,.154]} size={[.07,.012,.006]} color={active ? accent : '#879196'} glow={active}/>
    {!heater && <Shell at={[0,.159,.144]} size={[.341,.139,.015]} color="#b5c9d5" />}
    {Array.from({length:heater ? 13 : 6},(_,i) =>
      <Shell key={i} at={[0,.419-i*.024,.145]} size={[.284,.012,.011]} color={heater && active ? accent : graphite}/>)}
  </group>
}

function Fan({active,motion}) {
  const rotor = useRef()
  useFrame((_,delta) => { if (active && motion) rotor.current.rotation.z += delta*8 })
  return <group rotation={[0,-Math.PI/2,0]}>
    <Shell at={[0,0,0]} size={[.37,.37,.09]} color={porcelain} radius={.035}/>
    <group rotation={[Math.PI/2,0,0]}><Drum y={.047} radius={.149} height={.018} color={graphite}/></group>
    <group ref={rotor}>
      {[0,1,2,3,4].map(n=><group key={n} rotation={[0,0,n*Math.PI*.4]}>
        <Shell at={[0,.078,.063]} size={[.052,.112,.015]} color="#a8b7c0"/>
      </group>)}
    </group>
  </group>
}

export function Appliance({ control: {id, active, type}, motion }) {
  if (id === 'humidifier') return <Humidifier {...{active,motion}} />
  if (id === 'dehumidifier' || id === 'heater') return <AirUnit heater={id==='heater'} active={active}/>
  if (id === 'fan' || id === 'exhaust') return <Fan {...{active,motion}}/>
  if (id === 'guest-light' || id === 'bed-light') return <>
    <Drum y={.024} height={.048} radius={.097} color={graphite}/>
    <Drum y={.148} height={.24} radius={.015} color="#c79657"/>
    <Drum y={.314} height={.184} radius={.103} bottom={.151} color="#ffdda3" glow={active}/>
  </>
  if (type === 'Light') return <>
    <Shell at={[0,0,0]} size={[.407,.143,.084]} color={graphite}/>
    <Shell at={[0,0,.044]} size={[.362,.102,.063]} color="#ffe4af" glow={active}/>
  </>
  return <group rotation={[0,id==='outlet'? Math.PI/2 : 0,0]}>
    <Shell at={[0,0,0]} size={[.195,.151,.062]} color={porcelain}/>
    {id==='outlet' ? [-1,1].map(n=><Shell key={n} at={[n*.026,0,.031]} size={[.013,.057,.01]} color={graphite}/>) :
      <Shell at={[0,0,.035]} size={[.09,.081,.041]} color={active ? '#6590e4' : graphite} radius={.02}/>}
  </group>
}
