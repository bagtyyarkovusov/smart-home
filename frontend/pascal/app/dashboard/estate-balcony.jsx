import { useMemo } from 'react'
import { balcony, balconyLight, balconyShade } from './balcony.mjs'
import { parts, Structure } from './estate-geometry'

const rail = '#333840', wood = '#af8056', copper = '#cb966c', stone = '#b0a69a'
const edge = balcony.x + balcony.w, front = balcony.z + balcony.d

function terrace() {
  const { groups, box, pane, rail: glass, leaf, post } = parts()
  const center = balcony.x + balcony.w / 2
  box(stone, center,-.127,balcony.z+balcony.d/2,balcony.w,.25,balcony.d)
  for (let i = 0; i < 11; i++) {
    box(i % 3 ? '#8c6a54' : '#a47b5d',center,.005,balcony.z+(i+.5)*balcony.d/11,
      balcony.w,.018,balcony.d/11-.01)
  }

  glass('#83a3bb',center,.515,front-.055,balcony.w-.12,.89,.023)
  for (let i = 0; i <= 10; i++) box(rail,balcony.x+.055+i*(balcony.w-.11)/10,.495,front-.055,.041,.99,.068)
  for (const y of [.07,.975]) box(rail,center,y,front-.055,balcony.w-.11,.046,.078)
  for (const x of [balcony.x+.055,edge-.055]) {
    glass('#83a3bb',x,.515,balcony.z+balcony.d/2,.023,.89,balcony.d-.11)
    for (const y of [.07,.975]) box(rail,x,y,balcony.z+balcony.d/2,.078,.046,balcony.d-.11)
    box(rail,x,.495,balcony.z+.06,.068,.99,.041)
  }

  const { x, z } = balcony.cafe
  post(rail,x,.375,z,.091,.75,.091)
  post(rail,x,.043,z,.42,.064,.42)
  post(wood,x,.751,z,.63,.068,.63)
  post('#dec5a8',x+.10,.799,z+.08,.092,.056,.092)
  for (const side of [-1,1]) {
    const chair = x+side*.72
    box(copper,chair,.435,z,.39,.058,.46)
    for (const dx of [-.157,.157]) {
      for (const dz of [-.164,.164]) box(rail,chair+dx,.213,z+dz,.025,.424,.025)
    }
    box(rail,chair+side*.19,.665,z,.039,.39,.41,0,0,-side*.14)
    box(wood,chair+side*.202,.716,z,.047,.15,.405,0,0,-side*.14)
  }
  for (const { x, z, w } of balcony.planters) {
    box('#7d7165',x,.16,z,w,.32,.37)
    box('#523d30',x,.324,z,w-.045,.021,.314)
    for (let i = 0; i < Math.ceil(w * 5); i++) {
      const height = .24+.1*Math.cos(i*2.1)
      leaf(i%2 ? '#677283' : '#988879',x+(w-.19)*(i/Math.max(1,Math.ceil(w*5)-1)-.5),
        .36+height*.4,z+.07*Math.sin(i),.21,height,.26,i,0,i*.17)
    }
  }

  const { x: doorX, width, height } = balcony.door
  const wallZ = balcony.z
  const jambs = [doorX-width/2,doorX+width/2]
  for (const jamb of jambs) box(rail,jamb,height/2,wallZ,.05,height,.115)
  for (const y of [.032,height]) box(rail,doorX,y,wallZ,width+.056,.05,.115)
  // The sliding leaf sits behind the fixed pane, leaving an open right half.
  pane('#9db9c4',doorX-width*.275,height/2,wallZ,width*.5,height-.068,.019)
  box(rail,doorX-.024,height/2,wallZ,.029,height-.068,.079)
  box(copper,doorX-.105,1.15,wallZ+.041,.026,.18,.034)
  box(stone,doorX+.09,.026,wallZ+.11,width+.12,.038,.223)

  for (const x of [4.83, balconyLight[0]]) box(rail,x,balconyLight[1],balconyLight[2],.13,.34,.135)
  box(rail,9.55,1.67,wallZ+.108,.18,.298,.195)
  for (let i = 0; i < 5; i++) box('#aca19a',9.55,1.578+i*.045,wallZ+.213,.104,.008,.011)
  return groups
}

function lampFaces() {
  const { groups, bulb } = parts()
  for (const x of [4.83, balconyLight[0]]) bulb('#ffd4a1',x,balconyLight[1],balconyLight[2]+.073,.094,.23,.018)
  return groups
}

export function EstateBalcony({ controls, selectRoom, focused }) {
  const groups = useMemo(terrace, [])
  const bulbs = useMemo(lampFaces, [])
  const lighting = controls.find(({id})=>id==='balcony-light')
  const shade = controls.find(({id})=>id==='shade-balcony')
  const level = lighting?.active ? (lighting.brightness ?? 100)/100 : 0
  const extension = Math.max(.045, (1-(shade?.opening ?? 75)/100)*balconyShade.height)
  const [x,y,z] = balconyShade.position
  return <>
    <Structure groups={groups}/>
    {focused && [[0,balcony.door.x-balcony.door.width/2],
      [balcony.door.x+balcony.door.width/2,11.4]].map(([start,end])=><mesh key={start}
        position={[(start+end)/2,1.285,balcony.z-.02]}>
      <boxGeometry args={[end-start,2.56,.02]}/>
      <meshStandardMaterial color="#8eaebd" opacity={.27} transparent depthWrite={false} roughness={.18}/>
    </mesh>)}
    <Structure groups={bulbs} night={level}/>
    {level>0 && [4.83,balconyLight[0]].map(x=><pointLight key={x}
      position={[x,balconyLight[1]-.22,balconyLight[2]+.31]} color="#ffc88e" intensity={level*8} distance={3.3}/>)}
    <mesh position={[x,y,z]} castShadow>
      <boxGeometry args={[balconyShade.width+.10,.11,.13]}/>
      <meshStandardMaterial color={rail}/>
    </mesh>
    <mesh position={[x,y-.1,z+extension/2]} rotation={[.13,0,0]} castShadow>
      <boxGeometry args={[balconyShade.width,.033,extension]}/>
      <meshStandardMaterial color="#a37864" roughness={.9}/>
    </mesh>
    {selectRoom && <mesh position={[balcony.x+balcony.w/2,.025,balcony.z+balcony.d/2]}
      rotation={[-Math.PI/2,0,0]} onClick={event=>{
        event.stopPropagation()
        if (event.delta<=4) selectRoom(balcony.id)
      }}>
      <planeGeometry args={[balcony.w,balcony.d]}/>
      <meshBasicMaterial colorWrite={false} depthWrite={false}/>
    </mesh>}
  </>
}
