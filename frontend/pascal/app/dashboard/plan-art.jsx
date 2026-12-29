import { balcony, balconyDoorWall } from './balcony.mjs'
import { lightAt, wallRuns, windowCurtainId } from './model.mjs'

const border = '#695e50'

export function PlanFinishes() {
  return <defs>
    <pattern id="plan-wood" width="1.26" height=".36" patternUnits="userSpaceOnUse">
      <rect width="1.26" height=".36" fill="#ead3ac" />
      <path d="M0 0H1.26 M0 .18H1.26 M.43 0V.18 M.88 .18V.36" stroke="#bd986b" strokeWidth=".011" />
      <path d="M.1 .075Q.34 .055 .59 .075 T1.18 .075 M.06 .27Q.34 .294 .69 .272 T1.2 .272" fill="none" stroke="#d7b78f" strokeWidth=".01" />
    </pattern>
    <pattern id="plan-tile" width=".42" height=".42" patternUnits="userSpaceOnUse">
      <rect width=".42" height=".42" fill="#e8e7df" />
      <path d="M0 .42V0H.42" fill="none" stroke="#c1c1b3" strokeWidth=".015" />
    </pattern>
    <pattern id="plan-rug" width=".13" height=".13" patternUnits="userSpaceOnUse">
      <rect width=".13" height=".13" fill="#ecdcc0" />
      <path d="M0 .07L.065 .035 .13 .07" fill="none" stroke="#c4a383" strokeWidth=".013" />
    </pattern>
  </defs>
}

export function PlanBalcony({plan,lit}) {
  const front = balcony.z + balcony.d - .06
  const left = balcony.x + .06, right = balcony.x + balcony.w - .06
  const { x, z } = balcony.cafe
  const door = balcony.door
  return <g pointerEvents="none" strokeWidth=".05" stroke="#695852">
    <path d={`M${left} ${balcony.z}V${front}H${right}V${balcony.z}`} fill="none" stroke="#709fa9" strokeWidth=".093"/>
    {balcony.planters.map(p=><rect key={p.x} x={p.x-p.w/2} y={p.z-.18}
      width={p.w} height=".36" rx=".025" fill="#78815b"/>)}
    <circle cx={x} cy={z} r=".32" fill="#b88460"/>
    {[-.72,.72].map(dx=><rect key={dx} x={x+dx-.2} y={z-.23} width=".4" height=".46" rx=".04" fill="#bb976c"/>)}
    {!plan.walls.some(balconyDoorWall) && <path d={`M${door.x-door.width/2} ${balcony.z}h${door.width/2}`}
      stroke="#789cae" strokeWidth=".1"/>}
    <rect x="9.46" y={balcony.z+.018} width=".18" height=".16" rx=".023" fill="#41444e"/>
    {lit && <path d={`M4.84 ${balcony.z+.08}l-.48 .74h.96zM8.30 ${balcony.z+.08}l-.48 .74h.96z`}
      fill="#ffda95" fillOpacity=".63" stroke="none"/>}
  </g>
}

export function PlanWall({ wall, openings, t }) {
  const { angle, runs } = wallRuns(wall, openings)
  return <g pointerEvents="none" transform={`translate(${wall.start.join(' ')}) rotate(${angle * 180 / Math.PI})`}>
    {runs.map(({ from, to, opening }) => {
      if (!opening) return <line key={from} x1={from} x2={to} stroke="#3c4746" strokeWidth={wall.thickness || .12} />
      const width = to - from
      if (opening.type === 'window') return <g key={opening.id} transform={`translate(${from} 0)`}>
        <title>{t('窗户')}</title>
        <rect width={width} height=".13" y="-.065" fill="#d6eced" stroke="#537b82" strokeWidth=".023" />
        <path d={`M0 -.035H${width} M0 .035H${width} M${width / 2} -.065V.065`} stroke="#709fa9" strokeWidth=".019" />
      </g>
      if (balconyDoorWall(wall)) return <path key={opening.id} d={`M${from} 0h${width/2}`} stroke="#789cae" strokeWidth=".1"/>
      if (opening.openingKind === 'opening') return null
      const side = opening.swingDirection === 'outward' ? -1 : 1
      const right = opening.hingesSide === 'right'
      const sign = right ? -1 : 1
      return <g key={opening.id} transform={`translate(${right ? to : from} 0)`}>
        <title>{t('门及开启方向')}</title>
        <path d={`M0 0V${side * width} M0 ${side * width} A${width} ${width} 0 0 ${side === sign ? 0 : 1} ${sign * width} 0`} stroke="#8e684a" fill="none" strokeWidth=".022" />
        <circle r=".035" fill="#795b43" />
      </g>
    })}
  </g>
}

export function FurnitureSymbol({ asset, lamp, lampOn }) {
  const [width, , depth] = asset.dimensions
  const id = asset.id
  if (lamp) return <g stroke={border} strokeWidth=".024">
    <circle r=".215" fill={lampOn ? '#ffda7d' : '#f7edce'} />
    <circle r=".14" fill="none" /><circle r=".038" fill="#8e6e53" />
  </g>
  if (id === 'rug') return <g>
    <rect x={-width / 2} y={-depth / 2} width={width} height={depth} rx=".045" fill="url(#plan-rug)" stroke="#a66d4b" strokeWidth=".052" />
    <rect x={-width / 2 + .075} y={-depth / 2 + .075} width={width - .15} height={depth - .15} rx=".025" fill="none" stroke="#ce9d72" strokeWidth=".019" />
  </g>
  if (id === 'demo-sofa') return <g stroke="#344566" strokeWidth=".024">
    <rect x="-1.23" y="-.47" width="2.46" height=".94" rx=".1" fill="#7791ac" />
    <rect x="-1.16" y="-.45" width="2.32" height=".24" rx=".07" fill="#556b8a" />
    {[-.66, 0, .66].map((x) => <rect key={x} x={x - .319} y="-.20" width=".638" height=".59" rx=".06" fill="#9cb1ce" />)}
    {[-1.12, 1.12].map((x) => <rect key={x} x={x - .10} y="-.32" width=".20" height=".72" rx=".055" fill="#587099" />)}
    <rect x="-.96" y="-.23" width=".31" height=".24" rx=".05" fill="#c59870" />
    <rect x=".64" y="-.23" width=".3" height=".23" rx=".05" fill="#eadfbe" />
  </g>
  if (id === 'demo-desk' || id === 'demo-dining-table') return <g stroke={border} strokeWidth=".024">
    <rect x={-width / 2} y={-depth / 2} width={width} height={depth} rx=".036" fill="#bd9069" />
    {id === 'demo-desk' ? <><rect x="-.51" y="-.26" width=".42" height=".24" rx=".018" fill="#4f6264" />
      <path d="M-.50 -.085H-.10 M-.45 -.047H-.15" stroke="#a8b7b2" />
      <rect x=".20" y=".035" width=".22" height=".16" rx=".012" fill="#ece0bf" /></> :
      <><rect x="-.15" y="-.14" width=".30" height=".28" rx=".03" fill="#e2d6bb" />
        <circle cx=".24" r=".105" fill="#edeae0" /></>}
  </g>
  if (id === 'demo-chair') return <g stroke="#576963" strokeWidth=".023">
    <rect x="-.23" y="-.19" width=".46" height=".43" rx=".05" fill="#8eafa4" />
    <rect x="-.24" y="-.25" width=".48" height=".11" rx=".027" fill="#6c8c7e" />
  </g>
  if (id === 'demo-bookcase') return <g stroke={border} strokeWidth=".022">
    <rect x="-.60" y="-.17" width="1.20" height=".34" rx=".025" fill="#af8460" />
    {Array.from({ length: 10 }, (_, i) => <rect key={i} x={-.53 + i * .105} y="-.095" width=".075" height={.15 + (i % 3) * .025}
      fill={['#789a87', '#c69674', '#88a2aa', '#ded0a5'][i % 4]} />)}
  </g>
  if (id === 'lounge-chair') return <g stroke="#71503d" strokeWidth=".026">
    <path d="M-.42 -.38Q-.43 -.58 -.2 -.58H.2Q.43 -.58 .42 -.38L.36 .43Q.34 .53 .2 .53H-.2Q-.34 .53 -.36 .43Z" fill="#996b4e" />
    <rect x="-.29" y="-.2" width=".58" height=".6" rx=".15" fill="#be8e68" />
    <rect x="-.38" y="-.48" width=".76" height=".25" rx=".11" fill="#a77554" />
    <path d="M-.24 -.39h.48 M-.19 .31h.38" fill="none" opacity=".7" />
    <path d="M-.36 -.1v.44 M.36 -.1v.44" strokeWidth=".07" strokeLinecap="round" />
  </g>
  if (id === 'demo-single-bed') return <g transform="scale(.62 .90)"><FurnitureSymbol asset={{ ...asset, id: 'demo-bed' }} /></g>
  if (id === 'demo-bed') return <g stroke={border} strokeWidth=".025">
    <rect x="-.84" y="-1.09" width="1.68" height="2.18" rx=".065" fill="#aa7956" />
    <rect x="-.77" y="-.93" width="1.54" height="1.94" rx=".09" fill="#fbf3df" />
    <rect x="-.77" y="-.31" width="1.54" height="1.32" rx=".09" fill="#8ba9a1" />
    <path d="M-.75 -.22H.75 M-.75 -.08H.75" stroke="#52776e" />
    {[-.72, .07].map((x) => <rect key={x} x={x} y="-.84" width=".65" height=".39" rx=".09" fill="#fff9ee" />)}
  </g>
  if (id === 'demo-basin') return <g fill="#e3eeed" stroke="#667e7c" strokeWidth=".025">
    <rect x="-.44" y="-.255" width=".88" height=".51" rx=".035" />
    <ellipse rx=".28" ry=".17" fill="#b9d2d2" />
    <path d="M0 -.21v.13" strokeWidth=".043"/>
  </g>
  if (id === 'demo-toilet') return <g fill="#f2f6ec" stroke="#7b918c" strokeWidth=".021">
    <rect x="-.22" y="-.34" width=".44" height=".20" rx=".045" />
    <ellipse cy=".085" rx=".217" ry=".247" /><ellipse cy=".085" rx=".145" ry=".174" fill="#c8d8d3" />
  </g>
  if (id === 'demo-shower') return <g fill="none" stroke="#729b9d" strokeWidth=".023">
    <rect x="-.46" y="-.47" width=".92" height=".94" rx=".037" fill="#c3d9de" fillOpacity=".4" />
    <circle r=".066" /><path d="M-.09 0H.09 M0 -.09V.09" />
  </g>
  if (id === 'demo-print' || id === 'demo-poster') return <rect x={-width / 2} y="-.035" width={width} height=".07" rx=".018" fill="#a67854" stroke="#6a513d" strokeWidth=".015" />
  if (id === 'demo-kitchen') return <g stroke={border} strokeWidth=".02">
    <rect x="-1.23" y="-.33" width="2.46" height=".66" rx=".035" fill="#b7b5a8" />
    <rect x="-1.07" y="-.22" width=".55" height=".44" rx=".035" fill="#3d494d" />
    {[-.95, -.68].flatMap((x) => [-.10, .10].map((y) => <circle key={`${x},${y}`} cx={x} cy={y} r=".068" fill="none" stroke="#d0d4cf" />))}
    <rect x=".43" y="-.21" width=".58" height=".42" rx=".05" fill="#c9d9da" />
    <rect x=".5" y="-.15" width=".44" height=".31" rx=".04" fill="#9fb7be" />
    <path d="M.72 -.25v.13" strokeWidth=".04" />
  </g>
  if (id === 'potted-plant' || id === 'demo-foliage') return <g transform={id === 'demo-foliage' ? 'scale(1.68)' : undefined}>
    <circle r=".16" fill="#bd895d" stroke={border} strokeWidth=".02" />
    {[0, 72, 144, 216, 288].map((angle) => <ellipse key={angle} cy="-.09" ry=".11" rx=".062" fill="#537c52" transform={`rotate(${angle})`} stroke="#385d45" strokeWidth=".013" />)}
  </g>
  if (id === 'stool' || id === 'ceramic-vase') return <g stroke={border} strokeWidth=".025">
    <circle r={width * .46} fill={id === 'stool' ? '#c79a65' : '#b5c2b1'} />
    <circle r={width * .3} fill="none" stroke="#967451" />
  </g>
  return <g stroke={border} strokeWidth=".024">
    <rect x={-width / 2} y={-depth / 2} width={width} height={depth} rx=".065" fill="#bf9064" />
    <path d={`M${-width * .4} ${-depth * .2}H${width * .4} M${-width * .4} ${depth * .2}H${width * .4}`} stroke="#9b704a" />
    {id === 'coffee-table' && <><rect x="-.23" y="-.12" width=".28" height=".19" rx=".014" fill="#f1d7a8" />
      <circle cx=".26" cy=".05" r=".072" fill="#e7ede4" /></>}
  </g>
}

export function PlanDevice({ control, language }) {
  const [x, , z] = control.position
  const hue = control.active ? '#4748c4' : '#555f76'
  const symbols = { TV: ['电视', 'TV'], Climate: ['空调', 'AC'], Curtains: control.roller ? ['卷帘', 'Blind'] : ['窗帘', 'Curtains'], Light: ['灯', 'Light'],
    Sensor: ['人体传感器', 'Sensor'], Outlet: ['插座', 'Outlet'], Vacuum: ['扫地机器人', 'Vacuum'], Router: ['路由器', 'Router'], Hood: ['油烟机', 'Hood'] }
  const title = control.id === 'lamp-7' ? ['落地灯', 'Lamp'] : symbols[control.type] ?? [control.name, control.name]
  return <g role="button" tabIndex="0" aria-label={`${control.name}${language === 'en' ? ': ' : '：'}${control.status}`} transform={`translate(${x} ${z})`}
    onClick={control.select} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); control.select() } }}>
    <title>{control.name} · {control.status} · {control.confirmed}</title>
    {control.id === 'humidifier' ? <g stroke={hue} strokeWidth=".025">
      <circle r=".16" fill="#f7faff"/><circle r=".066" fill="#9dbdea"/>
    </g> : ['dehumidifier','heater'].includes(control.id) ? <g stroke={hue} strokeWidth=".023">
      <rect x="-.2" y="-.145" width=".4" height=".29" rx=".052" fill="#f7faff"/>
      <path d="M-.13 -.06H.13 M-.13 0H.13 M-.13 .06H.13"/>
    </g> : control.type === 'TV' ? <g>
      <rect transform="rotate(90)" x="-.67" y="-.063" width="1.34" height=".126" rx=".025" fill={hue} stroke="#283b40" strokeWidth=".026" />
      <path transform="rotate(90)" d="M-.49 -.025H.49" stroke="#baebee" strokeWidth=".02" />
    </g> : control.type === 'Climate' ? <g transform={`rotate(${-control.rotation*180/Math.PI})`}>
      <rect x="-.47" y="-.115" width=".94" height=".23" rx=".045" fill="#f6f7f0" stroke={hue} strokeWidth=".03" />
      <path d="M-.37 .055H.37" stroke={hue} strokeWidth=".025" />
    </g> : control.type === 'Curtains' ? <g transform={`rotate(${control.mount.angle * 180 / Math.PI})`}>
      <line x1={-control.mount.width / 2} x2={control.mount.width / 2} stroke="#8e8a76" strokeWidth=".04" />
      {control.roller ? <line x1={-control.mount.width / 2} x2={control.mount.width / 2} stroke={control.color}
        opacity={Math.max(.15, 1 - control.opening / 100)} strokeWidth=".108" /> :
        [-1, 1].map((n) => <line key={n} x1={n * control.mount.width / 2}
          x2={n * control.mount.width / 2 * Math.min(.92, control.opening / 100)} stroke={control.color} strokeWidth=".13" strokeDasharray=".045 .015" />)}
    </g> : <circle r=".135" fill="#f7f8ee" stroke={hue} strokeWidth=".042" />}

    {control.label && <text fontSize=".31" y=".52" stroke="#fffdf5" strokeWidth=".11" paintOrder="stroke" textAnchor="middle" fontWeight="650" fill="#22304a">{title[language === 'en' ? 1 : 0]}</text>}
  </g>
}

export function PlanLight({ plan, hour, controls }) {
  const { sun, warm, angle } = lightAt(hour)
  const windows = plan.walls.flatMap((wall) => {
    const { angle: wallAngle, runs } = wallRuns(wall, plan.openingsByWall.get(wall.id))
    return runs.filter(({ opening }) => opening?.type === 'window').map(({ from, to, opening }) => {
      const cx = Math.cos(wallAngle)
      const cz = Math.sin(wallAngle)
      const middle = (from + to) / 2
      const x = wall.start[0] + cx * middle
      const z = wall.start[1] + cz * middle
      const sign = (-cz * (plan.x + plan.w / 2 - x) + cx * (plan.z + plan.d / 2 - z)) >= 0 ? 1 : -1
      const reach = .48 + 1.47 * (1 - sun)
      const cover = (controls.find(({ id }) => id === windowCurtainId(opening))?.opening ?? 100) / 100
      const d = Math.max(.02, ((to - from) / 2) * cover)
      const slant = Math.cos(angle) * .78
      const dx = -cz * reach * sign + cx * slant
      const dz = cx * reach * sign + cz * slant
      return { id: opening.id, cover, points: [ `${x - cx * d},${z - cz * d}`, `${x + cx * d},${z + cz * d}`,
        `${x + cx * d + dx},${z + cz * d + dz}`, `${x - cx * d + dx},${z - cz * d + dz}`].join(' ') }
    })
  })
  return <g pointerEvents="none">
    <defs>
      <clipPath id="plan-room-light">{plan.rooms.map((room) => <rect key={room.id} x={room.x} y={room.z} width={room.w} height={room.d} />)}</clipPath>
      <radialGradient id="plan-lamp-light"><stop stopColor="#fff0ad" stopOpacity=".8" /><stop offset="1" stopColor="#ffd790" stopOpacity="0" /></radialGradient>
    </defs>
    <g clipPath="url(#plan-room-light)">
      <rect x={plan.x} y={plan.z} width={plan.w} height={plan.d} fill="#223659" opacity={.40 * (1 - sun)} />
      {windows.map(({ id, points, cover }) => <polygon key={id} points={points} fill={warm > .6 ? '#ffd28b' : '#fff3c2'} opacity={sun ? (.22 + sun * .15) * cover : 0} />)}
      {controls.filter((control) => control.type === 'Light').map((control) =>
        <circle key={control.id} className="plan-lamp-glow" cx={control.position[0]} cy={control.position[2]} r="1.17"
          fill="url(#plan-lamp-light)" opacity={control.active ? .55 + .4 * (1 - sun) : 0} />)}
    </g>
  </g>
}
