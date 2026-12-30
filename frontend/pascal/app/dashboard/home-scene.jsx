import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Clone, Html, OrbitControls, useGLTF, useTexture } from '@react-three/drei'
import { CanvasTexture, Color, MathUtils, RepeatWrapping, SRGBColorSpace, Vector3, Object3D } from 'three'
import { deviceId } from '../scene.mjs'
import { balcony, balconyDoorWall } from './balcony.mjs'
import { EstateBalcony } from './estate-balcony'
import { Estate, Stairs } from './estate-site'
import {OutdoorScene} from './outdoor-scene'
import { utilityRoom } from './villa.mjs'
import { Appliance } from './appliances'
import { lightAt, roomWallRuns } from './model.mjs'

function tileTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#b3b8be'
  ctx.fillRect(0, 0, 256, 256)
  ctx.fillStyle = '#e3e1da'
  ctx.fillRect(1, 1, 254, 254)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  return texture
}

function Floor({ room, onSelect, tint }) {
  const oak = useTexture('/materials/oak.webp')
  oak.colorSpace = SRGBColorSpace
  const { x, z, w, d, id } = room
  const texture = useMemo(() => {
    const tile = ['kitchen', 'bath','ensuite','laundry','balcony'].includes(id)
    const map = tile ? tileTexture() : oak.clone()
    map.wrapS = map.wrapT = RepeatWrapping
    map.anisotropy = 8
    const size = tile ? .52 : 2.85
    map.repeat.set(w/size, d/size)
    map.needsUpdate = true
    return map
  }, [id, w, d, oak])
  useEffect(() => () => texture.dispose(), [texture])
  return <mesh receiveShadow position={[x + w / 2, 0.005, z + d / 2]} rotation={[-Math.PI / 2, 0, 0]}
    onClick={(event) => { event.stopPropagation(); if (event.delta <= 4) onSelect(id) }}>
    <planeGeometry args={[w, d]} />
    <meshStandardMaterial map={texture} color={tint||'#ffffff'} emissive={tint||'#000000'} emissiveIntensity={.22} roughness={0.82} />
  </mesh>
}

function FadeLight({ at, color, active, intensity, distance, motion }) {
  const light = useRef(null)
  useFrame((_, delta) => {
    const target = active ? intensity : 0
    light.current.intensity = motion ? MathUtils.damp(light.current.intensity, target, 5, delta) : target
  })
  return <pointLight ref={light} position={at} color={color} distance={distance} />
}

function Daylight({ hour, center, radius, motion, exterior }) {
  const sky = useRef(null)
  const directional = useRef(null)
  const sunTarget = useMemo(() => new Object3D(), [])
  const backdrop = useMemo(() => new Color('#101014'), [])
  const tint = useMemo(() => ({ day: new Color('#fff6e7'), evening: new Color('#ffb984'), dusk: new Color('#728bb8'),
    pale: new Color('#252630'), dark: new Color('#0b0b10') }), [])
  const target = useMemo(() => new Color(), [])
  const { sun, warm, angle } = lightAt(hour)
  useFrame((_, delta) => {
    const t = motion ? 1 - Math.exp(-5 * delta) : 1
    sky.current.intensity = MathUtils.lerp(sky.current.intensity, exterior ? .69 + sun*1.04 : .52 + sun * 1.87, t)
    directional.current.intensity = MathUtils.lerp(directional.current.intensity, sun * (exterior?2.48:2.78), t)
    directional.current.position.x = MathUtils.lerp(directional.current.position.x, center[0] - (Math.cos(angle) + (exterior?.57:0)) * radius * 1.55, t)
    directional.current.position.y = MathUtils.lerp(directional.current.position.y, radius * (.27 + sun * 1.22), t)
    directional.current.position.z = MathUtils.lerp(directional.current.position.z, center[2] + radius * (exterior?.88:-.56), t)
    target.copy(tint.day).lerp(tint.evening, warm * .72)
    directional.current.color.lerp(target, t)
    target.copy(tint.dusk).lerp(tint.day, sun)
    sky.current.color.lerp(target, t)
    target.copy(tint.dark).lerp(tint.pale, sun * .87)
    backdrop.lerp(target, t)
  })
  return <>
    <primitive attach="background" object={backdrop} />
    <hemisphereLight ref={sky} args={['#fff4df', '#a5b5bb', 1.9]} />
    {exterior && <directionalLight color="#9db8e5" intensity={.75} position={[center[0]+8,10,center[2]-8]} />}
    <primitive object={sunTarget} position={center} />
    <directionalLight target={sunTarget} ref={directional} position={[center[0] - radius, radius * 1.3, center[2] - radius]} castShadow
      shadow-mapSize={[2048, 2048]} shadow-camera-left={-radius * .79} shadow-camera-right={radius * .79}
      shadow-camera-top={radius * .79} shadow-camera-bottom={-radius * .79} shadow-normalBias={.014} shadow-bias={-.00016} />
  </>
}

function Curtain({ control, motion }) {
  const { width, height, angle } = control.mount
  const left = useRef(null)
  const right = useRef(null)
  const roll = useRef(null)
  useFrame((_, delta) => {
    const closed = 1 - control.opening / 100
    if (control.roller) {
      const target = Math.max(.026, closed * height)
      roll.current.scale.y = motion ? MathUtils.damp(roll.current.scale.y, target, 5, delta) : target
      return
    }
    const target = width * (.07 + closed * .43)
    for (const [ref, direction] of [[left, -1], [right, 1]]) {
      const panel = ref.current
      panel.scale.x = motion ? MathUtils.damp(panel.scale.x, target, 5, delta) : target
      panel.position.x = direction * (width / 2 - panel.scale.x / 2)
    }
  })
  return <group position={[0, -.19, 0]} rotation={[0, -angle, 0]}>
    <Box at={[0, 0, 0]} size={[width + .08, .045, .066]} color={control.roller ? '#e0e5de' : '#9c7858'} />
    {control.roller ? <group ref={roll}>
      <Box at={[0, -.5, 0]} size={[width - .03, 1, .027]} color={control.color} />
      <Box at={[0, -.986, .013]} size={[width - .015, .027, .038]} color="#a1ada5" />
    </group> : [left, right].map((ref, panel) => <group key={panel} ref={ref}>
      <Box at={[0, -height / 2, 0]} size={[1, height, .034]} color={control.color} />
      {Array.from({ length: 7 }, (_, index) => <Box key={index}
        at={[index / 7 - .43, -height / 2, .027]} size={[1 / 18, height, .044]}
        color={new Color(control.color).multiplyScalar(index % 2 ? .84 : 1.07)} />)}
    </group>)}
  </group>
}

function Television({ active, motion }) {
  const screen = useRef(null)
  const picture = useRef(null)
  const [off, on] = useMemo(() => [new Color('#374446'), new Color('#59a7ae')], [])
  useFrame((_, delta) => {
    const t = motion ? 1 - Math.exp(-5 * delta) : 1
    screen.current.color.lerp(active ? on : off, t)
    screen.current.emissiveIntensity = MathUtils.lerp(screen.current.emissiveIntensity, active ? .62 : 0, t)
    picture.current.opacity = MathUtils.lerp(picture.current.opacity, active ? .92 : 0, t)
  })
  return <group position={[0, -.48, 0]} rotation={[0, -Math.PI / 2, 0]}>
    <Box at={[0, .05, 0]} size={[1.36, .71, .063]} color="#232b2d" />
    <mesh position={[0, .052, .036]}>
      <boxGeometry args={[1.28, .63, .012]} />
      <meshStandardMaterial ref={screen} color={off} emissive="#285269" emissiveIntensity={0} />
    </mesh>
    <mesh position={[-.28, -.08, .044]}>
      <boxGeometry args={[.48, .14, .008]} />
      <meshStandardMaterial ref={picture} color="#e3c18b" transparent opacity={0} depthWrite={false} />
    </mesh>
    <Box at={[0, -.351, 0]} size={[.37, .065, .23]} color="#323b3c" />
  </group>
}

// Feathered contact at the feet keeps shaded furniture grounded even at night.
function Footprint({ dimensions: [w,,d], scale = [1,1,1] }) {
  const shadow = useTexture('/materials/contact.webp')
  return <mesh position={[0,.019,0]} rotation={[-Math.PI/2,0,0]}>
    <planeGeometry args={[w*scale[0]+.24,d*scale[2]+.24]} />
    <meshBasicMaterial transparent opacity={.42} color="#422c26" map={shadow} depthWrite={false}/>
  </mesh>
}

function Furniture({ item, linked, lit, onSelect, motion, brightness }) {
  const { scene } = useGLTF(item.asset.src)
  const grain = useTexture('/materials/timber.jpg')
  // Share the geometry and texture across repeated furniture.
  const model = useMemo(() => {
    const copy = scene.clone()
    copy.traverse(node => {
      if (item.asset.id === 'demo-chair' && node.material) {
        node.material = node.material.clone()
        node.material.color.multiplyScalar(3)
        node.material.metalness = 0
      }
      if (node.material?.name === 'Timber') {
        node.material = node.material.clone()
        node.material.map = grain
      }
    })
    return copy
  }, [scene, grain, item.asset.id])
  const scale = (item.asset.scale || [1, 1, 1]).map((value, index) => value * (item.scale?.[index] ?? 1))
  return <group position={item.position} rotation={item.rotation} onClick={onSelect}>
    {item.position[1] === 0 && item.asset.id !== 'rug' &&
      <Footprint dimensions={item.asset.dimensions} scale={item.scale} />}
    {item.asset.id === 'coffee-table' && <group position={[0,.39,0]}>
      <Box at={[.21,.017,0]} size={[.235,.034,.32]} color="#40567c"/>
      <Box at={[.21,.046,0]} size={[.21,.024,.3]} color="#ece4d6"/>
      <mesh position={[-.23,.043,.048]} castShadow><cylinderGeometry args={[.06,.05,.086,24]}/><meshStandardMaterial color="#c87343"/></mesh>
    </group>}
    <Clone object={model} scale={scale} castShadow receiveShadow />
    {linked && <FadeLight color="#ffbb68" at={[0, item.asset.dimensions[1] * .83, 0]} active={lit} intensity={27 * (brightness ?? 100) / 100} distance={4} motion={motion} />}
  </group>
}

function Box({ at, size, color, emissive, opacity = 1 }) {
  return <mesh position={at} castShadow={opacity === 1} receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} emissive={emissive || '#000000'} roughness={.65}
      transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
  </mesh>
}

function InteriorWall({ wall, openings, fullWalls, focus, plan }) {
  const { angle, runs } = roomWallRuns(wall, openings, focus)
  if (!runs.length) return null
  const areas = focus ? [focus] : plan.rooms
  const front = wall.start[1] === wall.end[1] && (plan.levelId && !focus ? wall.start[1]>=8 : areas.some(area =>
    Math.abs(wall.start[1] - (area.z+area.d)) < .001 && (!['hall','living','kitchen','bath'].includes(area.id) || focus)))
  const cut = !fullWalls && plan.expanded && (front ||
    (focus?.id === 'bath' && wall.start[0] === focus.x && wall.end[0] === focus.x))
  const hasAC = wall.id === 'wall_dashboard_12'
  const height = Math.min(wall.height ?? 2.4, fullWalls ? 2.7 : hasAC ? 2.23 : 1.8)
  const thickness = wall.thickness || .13
  const paint = '#f5efe5'
  return <group position={[wall.start[0], 0, wall.start[1]]} rotation={[0, -angle, 0]}>
    {runs.map(({ from, to, opening }) => {
      const width = to - from
      const mid = (from + to) / 2
      if (cut) return opening?.type === 'door' ? null :
        <Box key={from} at={[mid,.082,0]} size={[width,.164,thickness]} color={paint} />
      if (!opening) return <group key={from}>
        <Box at={[mid, height / 2, 0]} size={[width, height, thickness]} color={paint} />
        <Box at={[mid,.064,0]} size={[width,.126,thickness+.026]} color="#d8c5af" />
      </group>
      if (opening.type === 'door') {
        const side = opening.swingDirection === 'outward' ? -1 : 1
        const right = opening.hingesSide === 'right'
        const sign = right ? -1 : 1
        const leafHeight = Math.min(opening.height, height)
        return <group key={opening.id}>
          {[from, to].map((edge) => <Box key={edge} at={[edge, leafHeight / 2, 0]} size={[.042, leafHeight, thickness + .025]} color="#a7876b" />)}
          {height > opening.height && <Box at={[mid, (opening.height + height) / 2, 0]} size={[width, height - opening.height, thickness]} color={paint} />}
          {opening.openingKind !== 'opening' && <group position={[right ? to : from, 0, 0]} rotation={[0, -side * sign * (opening.swingAngle ?? 0), 0]}>
            <Box at={[sign * (width - .04) / 2, leafHeight / 2, 0]} size={[width - .04, leafHeight - .025, .053]} color="#bb946f" />
            <Box at={[sign * width * .85, leafHeight * .53, .041]} size={[.13, .035, .042]} color="#a68c5a" />
          </group>}
        </group>
      }
      const bottom = Math.max(.02, opening.position[1] - opening.height / 2)
      const windowHeight = Math.min(opening.height, Math.max(.1, height - bottom - .04))
      const top = bottom + windowHeight
      return <group key={opening.id}>
        <Box at={[mid, bottom / 2, 0]} size={[width, bottom, thickness]} color={paint} />
        {height > top && <Box at={[mid, (top + height) / 2, 0]} size={[width, height - top, thickness]} color={paint} />}
        <Box at={[mid, bottom, 0]} size={[width + .07, .047, thickness + .10]} color="#f4ede1" />
        <Box at={[mid, top, 0]} size={[width, .045, .075]} color="#405352" />
        {[from, mid, to].map((edge) => <Box key={edge} at={[edge, bottom + windowHeight / 2, 0]} size={[.037, windowHeight, .07]} color="#405352" />)}
        <Box at={[mid, bottom + windowHeight / 2, 0]} size={[width - .035, windowHeight - .035, .015]} color="#a6cdd8" opacity={.36} />
      </group>
    })}
  </group>
}

function RobotVacuum({ active, motion }) {
  const robot = useRef(null)
  const phase = useRef(0)
  useFrame((_, delta) => {
    if (active && motion) phase.current += delta * .95
    const targetX = active && motion ? -.49 * (1 - Math.cos(phase.current)) : 0
    const targetZ = active && motion ? -.09 * (1 - Math.cos(phase.current)) : 0
    robot.current.position.x = motion ? MathUtils.damp(robot.current.position.x, targetX, 5, delta) : targetX
    robot.current.position.z = motion ? MathUtils.damp(robot.current.position.z, targetZ, 5, delta) : targetZ
    robot.current.rotation.y = phase.current * .65
  })
  return <group position={[0, -.42, 0]}>
    <Box at={[0, .055, .21]} size={[.39, .11, .16]} color="#697877" />
    <group ref={robot}>
      <mesh position={[0, .068, 0]} castShadow>
        <cylinderGeometry args={[.185, .187, .10, 32]} />
        <meshStandardMaterial color="#e7e8de" roughness={.42} />
      </mesh>
      <mesh position={[0, .125, -.03]}>
        <cylinderGeometry args={[.061, .061, .025, 20]} />
        <meshStandardMaterial color="#303f40" />
      </mesh>
      <Box at={[0, .122, .096]} size={[.057, .009, .017]} color={active ? '#64d7b0' : '#aab6a9'} emissive={active ? '#299c76' : undefined} />
    </group>
  </group>
}

function KitchenHood({ active, speed, motion }) {
  const fan = useRef(null)
  useFrame((_, delta) => { if (active && motion) fan.current.rotation.y += delta * speed * 7 })
  return <group position={[0, -.24, 0]}>
    <Box at={[0, .16, -.10]} size={[.29, .48, .24]} color="#aebcbb" />
    <Box at={[0, -.09, .04]} size={[.68, .115, .44]} color="#c5d2d0" />
    <Box at={[0, -.152, .043]} size={[.49, .02, .28]} color="#435555" />
    <group ref={fan} position={[.11, -.178, .045]}>
      <Box at={[0, 0, 0]} size={[.16, .012, .035]} color="#aabcb8" />
      <Box at={[0, 0, 0]} size={[.035, .012, .16]} color="#aabcb8" />
    </group>
    <Box at={[-.16, -.168, .10]} size={[.16, .02, .043]} color={active ? '#ffecaa' : '#8b9993'} emissive={active ? '#9a6d2a' : undefined} />
    <FadeLight at={[0, -.25, .08]} color="#f9d799" active={active} intensity={5} distance={1.55} motion={motion} />
  </group>
}

function WifiRouter({ active }) {
  return <group position={[0, -.39, 0]}>
    <Box at={[0, .027, 0]} size={[.30, .056, .20]} color="#4d5e5e" />
    {[-.11, .11].map((x) => <Box key={x} at={[x, .121, -.072]} size={[.022, .23, .022]} color="#354645" />)}
    {[-.072, 0, .072].map((x) => <Box key={x} at={[x, .035, .102]} size={[.022, .016, .012]} color={active ? '#78e5af' : '#879290'} emissive={active ? '#1d673f' : undefined} />)}
  </group>
}

function Fixture({ control, overlay, motion, showControl, hideCurtain }) {
  const lamp = control.id === deviceId
  const climate = control.type === 'Climate'
  const curtains = control.type === 'Curtains'
  const tv = control.type === 'TV'
  const vacuum = control.type === 'Vacuum'
  const hood = control.type === 'Hood'
  const router = control.type === 'Router'
  const balconyFixture = control.room === balcony.id
  return <group position={control.position}>
    {climate && <group position={[.01, -.29, 0]} rotation={[0, control.rotation, 0]}>
      <Box at={[0, 0, 0]} size={[.92, .245, .195]} color="#f3f2e7" />
      <Box at={[0, -.077, .104]} size={[.81, .046, .024]} color="#415459" />
      <group rotation={[control.active ? .4 : .02, 0, 0]}>
        <Box at={[0, -.089, .118]} size={[.78, .03, .038]} color="#b1c4c4" />
      </group>
      <Box at={[.33, .031, .105]} size={[.06, .018, .009]} color={control.active ? '#70c8ab' : '#9ba7a2'} />
    </group>}
    {vacuum && <RobotVacuum active={control.active} motion={motion} />}
    {hood && <KitchenHood active={control.active} speed={control.speed} motion={motion} />}
    {router && <WifiRouter active={control.active} />}
    {tv && <Television active={control.active} motion={motion} />}
    {curtains && !balconyFixture && !hideCurtain && <Curtain control={control} motion={motion} />}
    {!balconyFixture && !climate && !lamp && !curtains && !tv && !vacuum && !hood && !router && <Appliance control={control} motion={motion} />}
    {control.type === 'Light' && !lamp && !balconyFixture && <FadeLight at={[0, control.position[1] < 1 ? .33 : -.2, .16]} color="#f5cb91" active={control.active} intensity={11 * (control.brightness ?? 100)/100} distance={3} motion={motion} />}
    {showControl && <DeviceControl control={control} overlay={overlay} position={tv ? [.3, .42, -.29] : [0, control.labelHeight || 0, 0]} />}
  </group>
}

function DeviceControl({ control, overlay, position }) {
  return <Html position={position} portal={overlay} center zIndexRange={control.panel ? [40, 30] : [20, 0]}>
      <div className="home-device-anchor" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" className="home-device-marker" data-active={control.active}
          onClick={control.panel ? control.close : control.select} aria-expanded={Boolean(control.panel)}
          title={control.confirmed} aria-label={`${control.name}${control.language === 'en' ? ': ' : '：'}${control.status}`}>
          <i aria-hidden="true" />{control.name}
          <span>{control.status}</span>
        </button>
        {control.panel && <div className="home-device-popover" role="group" aria-label={control.language === 'en' ? `${control.name} controls` : `${control.name}控制`}
          onKeyDown={(event) => { if (event.key === 'Escape') control.close() }}>
          {control.panel}
        </div>}
      </div>
    </Html>
}

function FitCamera({ center, w, d, room, orbit, view, motion }) {
  const transition = useRef(null)
  const mounted = useRef(false)
  const camera = useThree((state) => state.camera)
  const { width, height } = useThree((state) => state.size)
  const [x,y,z] = center
  useEffect(() => {
    if (!height || !width || !orbit.current) return
    const closeUp = view==='garage'
    const outside = view==='exterior'
    const split = view==='split'
    const backyard = view==='outdoor', gate = view==='gate'
    const yaw = closeUp ? -.22 : backyard ? 3.46 : gate ? -.50 : outside ? -.46 : split ? .35 : room === 'living' ? .38 : room === 'bath' ? -.23 : room === 'study' ? -.47 : room === balcony.id ? -.18 : room ? -.31 : .14
    const pitch = closeUp ? .21 : backyard ? .53 : gate ? .31 : outside ? .38 : split ? .52 : room === balcony.id ? .35 : room ? .71 : .81
    const a = Math.abs(Math.sin(yaw)), b = Math.cos(yaw)
    const span = w*b + d*a
    const depth = d*b + w*a
    const elevation = depth*Math.sin(pitch) + (!room && view==='ground' ? 3.35 : room === 'study' ? 2.3 : 1.88)*Math.cos(pitch)
    const zoom = closeUp ? Math.min(width/5.35,height/3.87) : backyard ? Math.min(width/20.8,height/10.6) : gate ? Math.min(width/10,height/5.3) : outside ? Math.min(width/25.8,height/15.8) :
      split ? Math.min(width/15.2,height/13.5) : Math.min(width/span,height/elevation)*.91
    const distance = closeUp ? 9.6 : outside || backyard || gate ? 35 : Math.max(w,d,3)*1.6
    const dest = new Vector3(x+Math.sin(yaw)*Math.cos(pitch)*distance,
      y+Math.sin(pitch)*distance,z+b*Math.cos(pitch)*distance)
    const target=new Vector3(x,y,z)
    const controls=orbit.current
    function cancel(){transition.current=null}
    if (motion && mounted.current) transition.current={dest,target,zoom}
    else {
      cancel()
      camera.position.copy(dest)
      camera.zoom=zoom
      controls.target.copy(target)
      controls.update()
      camera.updateProjectionMatrix()
    }
    mounted.current=true
    controls.addEventListener('start',cancel)
    return ()=>controls.removeEventListener('start',cancel)
  }, [camera,width,height,x,y,z,d,w,room,orbit,view,motion])
  useFrame((_,delta)=>{
    const to=transition.current
    if(!to || !orbit.current) return
    const t=1-Math.exp(-delta*10)
    camera.position.lerp(to.dest,t)
    orbit.current.target.lerp(to.target,t)
    camera.zoom=MathUtils.lerp(camera.zoom,to.zoom,t)
    camera.updateProjectionMatrix()
    orbit.current.update()
    if(Math.abs(camera.zoom-to.zoom)<.01 && camera.position.distanceTo(to.dest)<.005) transition.current=null
  })
  return null
}

function perimeter(wall) {
  const [x,z]=wall.start, [u,v]=wall.end
  return (x===u && (x===0||x===11.4)) || (z===v && (z===0||z===8.2))
}

function Storey({ plan, room, selectRoom, bindings, lampOn, controls, fullWalls, motion, showLabels, language, overlay, outside, metrics, view }) {
  const focus = plan.sample && !utilityRoom(room) && plan.rooms.find(r => r.id === room)
  const lamp = controls.find(({ id }) => id === deviceId)
  const roomLabels = plan.sample && (showLabels || Object.keys(metrics).length>0) && !focus && !outside
  const areas = focus ? [focus] : plan.rooms
  const hasBalcony = areas.some(({id})=>id===balcony.id)
  const interior = areas.filter(({id})=>id!==balcony.id)
  return <>
    {plan.levelId && !focus && (!(outside || view==='split') || !plan.level) && <Stairs upper={!!plan.level} />}
    {!outside && !focus && plan.level===0 && <Box at={[9.7,-.133,.8]} size={[3.4,.24,1.6]} color="#918c88"/>}
    {!outside && interior.map((area) => <Box key={area.id} at={[area.x + area.w / 2, -.133, area.z + area.d / 2]}
      size={[area.w, .24, area.d]} color="#798298" />)}
    {interior.map((entry) => <Floor key={entry.id} room={entry} tint={metrics[entry.id]?.color} onSelect={outside ? ()=>{} : selectRoom} />)}
    {hasBalcony && <EstateBalcony controls={controls} selectRoom={selectRoom} focused={focus?.id===balcony.id}/>}
    {plan.walls.filter(w=>!balconyDoorWall(w) && (!outside || !perimeter(w))).map((wall) => <InteriorWall key={wall.id} wall={wall} openings={plan.openingsByWall.get(wall.id)}
      focus={focus} plan={plan} fullWalls={fullWalls} />)}
    {plan.items.filter(({ asset }) => asset?.src?.startsWith('/models/')).map((item) => {
      const linked = bindings[item.id] === deviceId
      const [px,,pz] = item.position
      const area = areas.find(r => px >= r.x && px <= r.x+r.w && pz >= r.z && pz <= r.z+r.d)
      if (focus && !area) return null
      return <Suspense key={item.id} fallback={null}>
        <Furniture brightness={lamp?.brightness} item={item} linked={linked} motion={motion} lit={linked && lampOn}
          onSelect={event => {
            event.stopPropagation()
            if (outside || event.delta > 4) return
            if (linked) lamp?.select()
            else if (area) selectRoom(area.id)
          }} />
      </Suspense>
    })}
    {roomLabels && areas.filter(r=>!utilityRoom(r.id) && (showLabels || metrics[r.id])).map(r=>
      <Html key={r.id} position={[r.x+r.w/2,.81,r.z+r.d/2]} portal={overlay} center zIndexRange={[20,0]}>
        <button className="home-device-marker room-marker" onClick={()=>selectRoom(r.id)}>
          {language==='en'?r.english:r.name}{metrics[r.id] && <strong>{metrics[r.id].value}</strong>}
        </button>
      </Html>)}
    {controls.filter(c => !focus || (c.physicalRoom || c.room) === room).map((control) =>
      <Fixture hideCurtain={plan.expanded && !fullWalls && control.id === 'shade'} key={control.id} control={control} overlay={overlay} motion={motion} showControl={showLabels && !roomLabels && (!room || room === (control.physicalRoom || control.room))} />)}
  </>
}

function ExteriorMarkers({ plans, controls, selectedRoom, selectRoom, language, overlay }) {
  const spots = {
    living:[1.85,1.4,8.8], dining:[5.6,1.55,8.6], kitchen:[7.8,1.3,8.75],
    bedroom:[3.85,4.1,9.48], balcony:[10.85,4.05,9.8],
  }
  return plans.flatMap(plan=>plan.rooms).filter(room=>spots[room.id]).map(room=>{
    const on=controls.some(device=>device.room===room.id&&device.type==='Light'&&device.active)
    const label=language==='en'?room.english||room.name:room.name
    return <Html key={room.id} position={spots[room.id]} portal={overlay} center zIndexRange={[24,2]}>
      <button type="button" className="estate-zone-dot" title={label} aria-label={label}
        aria-pressed={selectedRoom===room.id} data-on={on} onClick={()=>selectRoom(room.id)}>
        <span aria-hidden="true"/>
      </button>
    </Html>
  })
}

function Speakers({ floor, ids, open }) {
  return floor.rooms.filter(room=>ids.includes(room.id)).map(room=><group key={room.id}
    position={[room.x+room.w-.3, .45, room.z+room.d-.3]}
    onClick={event=>{if(event.delta<=4){event.stopPropagation();open(room.id)}}}>
    <Box at={[0,0,0]} size={[.26,.56,.25]} color="#242326"/>
    {[.12,-.12].map((y,index)=><mesh key={y} position={[0,y,.127]}>
      <circleGeometry args={[index ? .075 : .048,14]}/>
      <meshStandardMaterial color="#b3907a"/>
    </mesh>)}
  </group>)
}

class SceneBoundary extends Component {
  state = {failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

export default function HomeScene(props) {
  const {plan,plans,room,view,hour,energy,outdoor,onGarage,controls,t,language,demoFrame}=props
  // Software rasterizers can stall even the surrounding HTML controls when
  // continuously shading two furnished floors. Draw only on changes there.
  const [software,setSoftware]=useState(null)
  function configure({gl}) {
    const context=gl.getContext()
    const info=context.getExtension('WEBGL_debug_renderer_info')
    const name=info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''
    setSoftware(/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(name))
  }
  const motion=props.motion && !software
  const closeUp=view==='garage', outside=['exterior','outdoor','gate','garage'].includes(view), split=view==='split'
  const focus=plan.sample && !utilityRoom(room) && plan.rooms.find(r=>r.id===room)
  const {x,z,w,d}=focus||plan
  const radius=closeUp ? 8 : outside ? 19 : Math.max(w,d,3)
  const center=closeUp ? [13.58,1.56,7.83] : view==='outdoor' ? [8.65,.7,-5.2] : view==='gate' ? [5.52,.61,10.9] : outside ? [7.35,2.25,7.1] : [x+w/2,split?3.65:room==='study'?1.02:!room && view==='ground' && plan.levelId ? 1.32 : .86,z+d/2]
  const overlay=useRef(null), orbit=useRef(null)
  const fallback = <p className="home-no-webgl">{props.modelFallback || (closeUp ? (language==='en' ? '3D is unavailable. The garage controls still work.' : '无法显示 3D，仍可操作车库。') : t('浏览器无法启动 3D。可以切换到 2D 户型图。'))}</p>
  return <div className="home-scene">
    <div className="home-scene-overlay" ref={overlay} />
    <SceneBoundary fallback={fallback}><Canvas orthographic onCreated={configure} dpr={software ? .75 : [1,1.65]}
      shadows={software===false} frameloop={software?'demand':'always'} camera={{position:[6,12,12],near:.05,far:250}}
      fallback={fallback}>
      {software!==null && <>
      <OrbitControls ref={orbit} minZoom={3} maxZoom={1200}
        minPolarAngle={.05} maxPolarAngle={Math.PI*.48} makeDefault />
      <FitCamera {...{center,w,d,orbit,view,motion}} room={focus?.id}/>
      <Daylight {...{hour,center,radius,motion}} exterior={outside} />
      <mesh position={[center[0],outside?-.41:-.27,center[2]]} rotation={[-Math.PI/2,0,0]} receiveShadow>
        <planeGeometry args={[radius*4,radius*4]}/>
        <shadowMaterial transparent opacity={.075}/>
      </mesh>
      {outside && <Estate hour={hour} motion={motion} onGarage={onGarage}
        garage={energy?.garage || {open:false,parked:true}} solarKW={lightAt(hour).sun>0 ? energy?.solarKW||0 : 0}
        lightsOn={demoFrame?!!demoFrame.room:controls.some(c=>c.type==='Light' && c.active)} />}
      {!demoFrame && view==='exterior' && <ExteriorMarkers {...{plans,controls,overlay}} selectedRoom={room}
        selectRoom={props.selectRoom} language={props.language}/>}
      {outside && outdoor && <OutdoorScene {...{outdoor,motion}}/>}
      {(split||outside?plans:[plan]).map(floor=>
        <group key={floor.levelId||'existing'} position={[0,floor.level && (split||outside)?(split?5.55:balcony.elevation):0,0]}>
          <Storey {...props} motion={motion} plan={floor} controls={controls.filter(c=>c.level===floor.level)}
            overlay={overlay} fullWalls={outside||props.fullWalls} showLabels={!outside&&props.showLabels}
            outside={outside} selectRoom={closeUp||demoFrame?undefined:props.selectRoom} />
          {plan.sample && props.onAudioZone && <Speakers floor={floor} ids={props.speakerRooms} open={props.onAudioZone}/> }
        </group>)}
      </>}
    </Canvas></SceneBoundary>
  </div>
}
