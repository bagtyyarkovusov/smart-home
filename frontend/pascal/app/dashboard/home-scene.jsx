import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Clone, ContactShadows, Html, OrbitControls, useGLTF } from '@react-three/drei'
import { CanvasTexture, Color, MathUtils, RepeatWrapping, SRGBColorSpace } from 'three'
import { deviceId } from '../scene.mjs'
import { lightAt, wallRuns } from './model.mjs'

function floorTexture(tile) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = tile ? '#d9d8ce' : '#bd956f'
  ctx.fillRect(0, 0, 256, 256)
  for (let y = 0; y < 256; y += tile ? 64 : 32) {
    const height = tile ? 64 : 32
    for (let x = y % (height * 2) ? -64 : 0; x < 256; x += tile ? 64 : 128) {
      const width = tile ? 64 : 128
      const tone = 0.025 + ((x + 64 + y * 3) % 11) * 0.009
      ctx.fillStyle = `rgba(255,249,233,${tone})`
      ctx.fillRect(x, y, width - 1, height - 1)
      ctx.strokeStyle = tile ? '#b8b9af' : '#886246'
      ctx.lineWidth = tile ? 2 : 1
      ctx.strokeRect(x, y, width, height)
      if (!tile) {
        for (let line = 3; line < height; line += 5) {
          ctx.strokeStyle = line % 2 ? '#96714c45' : '#ffe8b745'
          ctx.beginPath()
          ctx.moveTo(x + 2, y + line)
          ctx.bezierCurveTo(x + 38, y + line - 2, x + 68, y + line + 3, x + width - 2, y + line)
          ctx.stroke()
        }
      }
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  return texture
}

function Floor({ room, active, onSelect }) {
  const { x, z, w, d, id } = room
  const texture = useMemo(() => {
    const map = floorTexture(['kitchen', 'bath'].includes(id))
    map.repeat.set(Math.max(1, w / 1.8), Math.max(1, d / 1.8))
    return map
  }, [id, w, d])
  useEffect(() => () => texture.dispose(), [texture])
  return <mesh receiveShadow position={[x + w / 2, 0.005, z + d / 2]} rotation={[-Math.PI / 2, 0, 0]}
    onClick={(event) => { event.stopPropagation(); onSelect(id) }}>
    <planeGeometry args={[w, d]} />
    <meshStandardMaterial map={texture} color={active ? '#e1f6e8' : '#ffffff'} roughness={0.82} />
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

function Daylight({ hour, center, radius, motion }) {
  const sky = useRef(null)
  const directional = useRef(null)
  const backdrop = useRef(new Color('#e8eeeb'))
  const tint = useMemo(() => ({ day: new Color('#fff4d9'), evening: new Color('#ffb984'), dusk: new Color('#728bb8'),
    pale: new Color('#e8eeeb'), dark: new Color('#62758b') }), [])
  const target = useMemo(() => new Color(), [])
  const { sun, warm, angle } = lightAt(hour)
  useFrame((_, delta) => {
    const t = motion ? 1 - Math.exp(-5 * delta) : 1
    sky.current.intensity = MathUtils.lerp(sky.current.intensity, .52 + sun * 1.45, t)
    directional.current.intensity = MathUtils.lerp(directional.current.intensity, sun * 3.2, t)
    directional.current.position.x = MathUtils.lerp(directional.current.position.x, center[0] - Math.cos(angle) * radius * 1.55, t)
    directional.current.position.y = MathUtils.lerp(directional.current.position.y, radius * (.27 + sun * 1.22), t)
    directional.current.position.z = MathUtils.lerp(directional.current.position.z, center[2] - radius * .90, t)
    target.copy(tint.day).lerp(tint.evening, warm * .72)
    directional.current.color.lerp(target, t)
    target.copy(tint.dusk).lerp(tint.day, sun)
    sky.current.color.lerp(target, t)
    target.copy(tint.dark).lerp(tint.pale, .35 + .65 * sun)
    backdrop.current.lerp(target, t)
  })
  return <>
    <primitive attach="background" object={backdrop.current} />
    <hemisphereLight ref={sky} args={['#fff4df', '#a5b5bb', 1.9]} />
    <directionalLight ref={directional} position={[center[0] - radius, radius * 1.3, center[2] - radius]} castShadow
      shadow-mapSize={[1024, 1024]} shadow-camera-left={-radius * 1.4} shadow-camera-right={radius * 1.4}
      shadow-camera-top={radius * 1.4} shadow-camera-bottom={-radius * 1.4} shadow-normalBias={.035} />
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

function Furniture({ item, linked, lit, onSelect, motion, brightness }) {
  const { scene } = useGLTF(item.asset.src)
  const scale = (item.asset.scale || [1, 1, 1]).map((value, index) => value * (item.scale?.[index] ?? 1))
  return <group position={item.position} rotation={item.rotation} onClick={onSelect}>
    <Clone object={scene} scale={scale} castShadow receiveShadow />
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

function InteriorWall({ wall, openings, fullWalls }) {
  const { angle, runs } = wallRuns(wall, openings)
  const height = Math.min(wall.height ?? 2.4, fullWalls ? 2.4 : 1.72)
  const thickness = wall.thickness || .13
  const paint = '#e8e3d7'
  return <group position={[wall.start[0], 0, wall.start[1]]} rotation={[0, -angle, 0]}>
    {runs.map(({ from, to, opening }) => {
      const width = to - from
      const mid = (from + to) / 2
      if (!opening) return <Box key={from} at={[mid, height / 2, 0]} size={[width, height, thickness]} color={paint} />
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
    const targetX = active && motion ? .63 * Math.sin(phase.current) : 0
    const targetZ = active && motion ? -.30 * (1 - Math.cos(phase.current)) : 0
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

function Fixture({ control, overlay, motion, showControl }) {
  const lamp = control.id === deviceId
  const climate = control.type === 'Climate'
  const curtains = control.type === 'Curtains'
  const tv = control.type === 'TV'
  const vacuum = control.type === 'Vacuum'
  const hood = control.type === 'Hood'
  const router = control.type === 'Router'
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
    {curtains && <Curtain control={control} motion={motion} />}
    {!climate && !lamp && !curtains && !tv && !vacuum && !hood && !router && <mesh position={[0, control.yOffset, 0]} castShadow>
      <cylinderGeometry args={[.14, .14, .07, 24]} />
      <meshStandardMaterial color={control.active ? '#ead6ad' : '#bdbdb6'} emissive={control.active ? '#f1ad53' : '#000000'} emissiveIntensity={.45} />
    </mesh>}
    {control.type === 'Light' && !lamp && <FadeLight at={[0, -.2, 0]} color="#f5cb91" active={control.active} intensity={11 * (control.brightness ?? 100)/100} distance={3} motion={motion} />}
    {showControl && <DeviceControl control={control} overlay={overlay} position={tv ? [.3, .42, -.29] : undefined} />}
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

function FitCamera() {
  const camera = useThree((state) => state.camera)
  const { width, height } = useThree((state) => state.size)
  useEffect(() => {
    if (!height) return
    const aspect = width / height
    camera.fov = Math.min(62, 42 + Math.max(0, 1.22 - aspect) * 27)
    camera.updateProjectionMatrix()
  }, [camera, width, height])
  return null
}

export default function HomeScene({ plan, room, selectRoom, bindings, lampOn, controls, hour, fullWalls, motion, t, showLabels }) {
  const { x, z, w, d } = plan
  const radius = Math.max(w, d, 3)
  const center = [x + w / 2, 0, z + d / 2]
  const overlay = useRef(null)
  const lamp = controls.find(({ id }) => id === deviceId)
  return <div className="home-scene">
    <div className="home-scene-overlay" ref={overlay} />
    <Canvas key={`${x},${z},${w},${d}`} dpr={[1, 1.75]} shadows camera={{
    position: [center[0] + radius * .56, radius * 1.28, center[2] + radius * .76], fov: 42,
    near: .05, far: radius * 30,
  }} fallback={<p className="home-no-webgl">{t('浏览器无法启动 3D。可以切换到 2D 户型图。')}</p>}>
    <FitCamera />
    <Daylight {...{ hour, center, radius, motion }} />
    <OrbitControls target={center} minDistance={radius * .45} maxDistance={radius * 2.8}
      minPolarAngle={.05} maxPolarAngle={Math.PI * .48} makeDefault />
    {plan.rooms.map((area) => <Box key={area.id} at={[area.x + area.w / 2, -.133, area.z + area.d / 2]}
      size={[area.w, .24, area.d]} color="#8a8e86" />)}
    <ContactShadows position={[center[0], -.26, center[2]]} opacity={.42} scale={radius * 2.5} blur={2.1} far={3} frames={1} />
    {plan.rooms.map((entry) => <Floor key={entry.id} room={entry} active={entry.id === room} onSelect={selectRoom} />)}
    {plan.walls.map((wall) => <InteriorWall key={wall.id} wall={wall} openings={plan.openingsByWall.get(wall.id)}
      fullWalls={fullWalls} />)}
    {plan.items.filter(({ asset }) => asset?.src?.startsWith('/models/')).map((item) => {
      const linked = bindings[item.id] === deviceId
      return <Suspense key={item.id} fallback={null}>
        <Furniture brightness={lamp?.brightness} item={item} linked={linked} motion={motion} lit={linked && lampOn} onSelect={linked ? (event) => { event.stopPropagation(); lamp?.select() } : undefined} />
      </Suspense>
    })}
    {controls.map((control) => <Fixture key={control.id} control={control} overlay={overlay} motion={motion} showControl={showLabels && (!room || room === control.room)} />)}
    </Canvas>
  </div>
}
