import { useMemo } from 'react'
import { balcony } from './balcony.mjs'
import { parts, Structure } from './estate-geometry'
import { lightAt } from './model.mjs'
import { Garage } from './estate-garage'
import { carriageway, drivewayApron } from './garage-path.mjs'

const plaster = '#fff5e5', graphite = '#303940', bronze = '#77503a', oak = '#bf8453'
const amber = '#ffcc85', silver = '#b5b8b5', glass = '#91bed1'
const bay = balcony.elevation

function staircase() {
  const { groups, box, post } = parts()
  const run = 3.18 / 15, rise = bay / 15
  for (let i = 0; i < 15; i++) {
    const x = 11.29 - run * (i + .5), y = rise * (i + 1)
    box('#d9c3a8', x, y / 2 - .025, .8, run, y - .05, 1.32)
    box(oak, x + .01, y - .025, .8, run + .02, .05, 1.36)
    for (const z of [.16, 1.44]) {
      if (z > 1 && (i < 4 || i > 10)) continue
      post(graphite, x, y + .44, z, .028, .88, .028)
    }
  }
  for (const [z,n] of [[.16,15],[1.44,7]]) {
    box(bronze, 9.7, rise * 8 + .89, z, n * Math.hypot(run, rise), .065, .065, 0, 0, -Math.atan2(rise, run))
  }
  return groups
}

export function Stairs({ upper = false }) {
  const groups = useMemo(staircase, [])
  return <group position={[0, upper ? -bay : 0, 0]}><Structure groups={groups} /></group>
}

// From a start point, run along +x (facade) or +z (return).
function glazing({ box, pane, rail }, x, y, z, width, count, side = false, height = 2.58) {
  function span(draw, color, u, v, w, h, d) {
    if (side) draw(color, x, y + v, z + u, d, h, w)
    else draw(color, x + u, y + v, z, w, h, d)
  }
  span(height < 1 ? rail : pane, glass, width / 2, height / 2, width, height, .015)
  for (let i = 0; i <= count; i++) {
    span(box, graphite, i * width / count, height / 2, .053, height, .086)
  }
  for (const v of [.037, height - .037]) span(box, graphite, width / 2, v, width, .074, .105)
}

function villa(p) {
  const { box, bulb } = p
  box('#9d998c', 5.7,-.16,4.1, 11.7,.31,8.45)
  // The intermediate deck leaves the full stairwell open.
  box(plaster, 4,2.71,.75, 8,.27,1.7)
  box(plaster, 5.7,2.71,4.9, 11.4,.27,6.6)
  box(plaster, 9.7,2.71,-.035, 3.4,.27,.13)
  for (const y of [0, bay]) {
    if (y) {
      const { x, width } = balcony.door
      glazing(p, 0,y,balcony.z, x-width/2,1)
      glazing(p, x+width/2,y,balcony.z, 11.4-x-width/2,7)
    } else glazing(p, 0,y,8.22, 11.4,8)
    glazing(p, -.026,y,0, 8.22,6,true)
    glazing(p, 0,y,-.035, 8,6)
    box(plaster, 9.7,y+1.29,-.045, 3.4,2.58,.15)
    if (y) glazing(p, 11.42,y,0, 8.22,6,true)
    else box(plaster, 11.42,1.29,4.1, .17,2.58,8.2)
    for (const x of [0,3,8,11.4]) box(plaster, x,y+1.29,8.23, .26,2.58,.26)
    for (const z of [0,4,8]) box(plaster, -.04,y+1.29,z, .27,2.58,.39)
    for (const x of [0,5,8,11.4]) box(plaster, x,y+1.29,0, .28,2.58,.24)
  }

  // Recessed entrance inside the covered west approach.
  box(bronze, -.12,1.28,3.34, .18,2.56,1.28)
  box(oak, -.22,1.16,3.34, .07,2.32,1.08)
  box(graphite, -.3,1.12,3.69, .06,1.03,.047)
  box(plaster, -.85,2.51,3.34, 1.7,.14,2.2)
  bulb(amber, -.67,2.425,3.34, .14,.032,1.33)
  box(plaster, -.83,-.13,3.34, 1.68,.25,2)
  // Staggered cedar fins, with deep reveals and alternating grain.
  for (const [start, y, count] of [[2.18,0,8],[7.42,0,7],[.13,bay,7],[7.35,bay,9]]) {
    for (let i = 0; i < count; i++) {
      box(i % 3 ? oak : '#d09a66', start+i*.144,y+1.29,8.42, .083,2.58,.32)
    }
  }
  for (let i = 0; i < 13; i++) box(oak, -.21,4.14,2.38+i*.14, .26,2.58,.085)
  for (const x of [3.14,7.24,10.79]) {
    box(graphite,x,1.65,8.34,.14,.48,.13)
    bulb(amber,x,1.65,8.415,.1,.4,.03)
  }
  // Cantilevered roof. The balcony itself is shared across all upper views.
  box(graphite, 5.68,5.45,4.54, 12.66,.15,10.4)
  box(plaster, 5.68,5.69,4.54, 12.74,.33,10.49)
  box('#bab9ad', 5.68,5.86,4.54, 12.21,.024,9.96)
  for (const x of [-.51,11.87]) box(plaster, x,5.925,4.54, .29,.15,10.49)
  for (const z of [-.57,9.65]) box(plaster, 5.68,5.925,z, 12.16,.15,.27)
  bulb(amber, 5.68,5.39,9.755, 12.27,.048,.079)
  for (const x of [-.4,11.8]) box(plaster, x,4.1,8.93, .19,2.57,1.51)
}

function solar(active) {
  const { groups, box, metal } = parts()
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 7; col++) {
      const x = 1.19 + col * 1.48, z = 1.54 + row * 2.52
      box(graphite,x,6.1,z-.83,1.16,.45,.085)
      metal(silver,x,6.21,z,1.45,.084,2.2,.22)
      metal(active ? '#315683' : '#1c3450',x,6.257,z+.012,1.36,.024,2.11,.22)
      box('#7992a5',x,6.273,z+.014,.014,.01,2.09,.22)
      for (let i = -2; i <= 2; i++) box('#7891a8',x,6.273-i*.077,z+.014+i*.341,1.35,.009,.016,.22)
    }
  }
  return groups
}

function garden(p) {
  const { box, post, leaf, bulb, shade, spill } = p
  const stone = '#ddd5c5', darkGreen = '#333b44', turf = '#53565e'
  // Shallow plinth under the lawn and carriageway.
  box('#4e535e', 7.55,-.525,7.15, 22.9,.47,20.3)
  box('#515c65', 7.55,-.78,7.15, 22.62,.095,20.02)
  box(turf, 7.55,-.235,4.77, 22.9,.15,15.54)
  const { west, east, near, far } = carriageway
  const roadCenter = (near + far) / 2
  box('#899581', (19+east)/2,-.525,roadCenter, east-19,.47,far-near)
  box('#656e79', (west+east)/2,-.235,roadCenter, east-west,.13,far-near)
  const apron = drivewayApron
  for (const [start,end] of [[west,apron.west],[apron.east,19]]) {
    box(stone, (start+end)/2,-.19,near-.38, end-start,.2,.76)
  }
  for (let i = 0; i < 12; i++) box('#f5efda',-2.45+i*2.5,-.162,15.3,1.45,.01,.077)
  for (let i = 0; i < 13; i++) box(stone, -1.12,-.105,4.76+i*.58, 1.24,.122,.51)
  for (let i = 0; i < 6; i++) box(stone, 5.5,-.105,10.72+i*.318, 1.57,.122,.28)
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 4; j++) box('#c2c2bc', 11.97+j*1.09,-.13,8.55+i*.714, 1.073,.18,.698)
  }
  box('#a6a39d', (apron.west+apron.east)/2,-.224,(apron.near+apron.far)/2,
    apron.east-apron.west,.115,apron.far-apron.near)
  // Plank terrace with a low banquette and side table.
  box(bronze, 5.65,-.095,9.31, 11.7,.18,2.24)
  for (let i = 0; i < 15; i++) box(i % 3 ? oak : '#b67a4e', 5.65,.003,8.28+i*.148,11.69,.016,.139)
  function bench(x, y, z) {
    box(bronze, x,y+.17,z,2.12,.3,.76)
    box('#f1e2bf', x,y+.42,z,2.12,.21,.76)
    box('#f8ebd4', x,y+.67,z-.34,2.12,.49,.17,-.18)
    for (const end of [-1,1]) {
      box(oak, x+end*1.08,y+.4,z,.1,.43,.78)
      box(end > 0 ? '#d48057' : '#647586',x+end*.72,y+.67,z-.12,.38,.37,.13,-.24,0,end*.15)
    }
    post(graphite,x,y+.19,z+.77,.11,.35,.11)
    post(stone,x,y+.37,z+.77,.68,.055,.68)
  }
  bench(1.77,.014,9.03)
  bench(13.51,bay,6.05)

  function hedge(x, y, z, width, depth) {
    box('#dfd6c0',x,y+.185,z,width,.37,depth)
    box(darkGreen,x,y+.397,z,width-.11,.07,depth-.1)
    for (let i = 0; i < 8 * Math.max(width,depth); i++) {
      const size = .28 + .17 * (1 + Math.sin(i*19.42))
      leaf(i % 4 ? '#4f5965' : '#707c8a',x+Math.sin(i*1.6)*(width-.32)/2,y+.43+size*.23,
        z+Math.cos(i*.29)*(depth-.32)/2, size,size*1.13,size,i,0,i*.41)
    }
  }
  hedge(8.31,.01,10.14,3.4,.55)
  hedge(15.46,bay,5.2,.55,4.55)
  hedge(-3.51,-.16,5.51,.66,8.5)
  hedge(17.69,-.16,7.21,.75,6.3)
  hedge(2.13,-.16,12.12,3.45,.55)

  // A branched trunk supports asymmetric clusters of faceted leaves.
  function tree(x, z, s, warm) {
    const greens = warm ? ['#758837','#91a045','#b1b953','#c9bd65'] :
      ['#345c49','#477861','#66914d','#8baa58']
    shade('#163827',x,-.15,z,2.56*s,.007,1.92*s)
    post('#79573d',x,1.21*s-.16,z,.23*s,2.42*s,.23*s)
    for (let i = 0; i < 14; i++) {
      const a = 2.4*i, r = .96*Math.sqrt(i/14), h = 4.07-i*.089
      const cx = x + Math.sin(a)*r*s, cz = z + Math.cos(a)*r*s
      post('#75533d',(cx+x)*.5,(h-1.04)*s,(cz+z)*.5,.105*s,Math.hypot(1.76,r)*s,.105*s,
        Math.atan2(r*Math.cos(a),1.76),0,-Math.asin(r*Math.sin(a)/Math.hypot(1.76,r)))
      for (let k = 0; k < 11; k++) {
        const scale = s*(k === 0 ? 1.25 : .52+.21*Math.sin(i+k))
        const offset = k === 0 ? 0 : s*.54
        leaf(greens[(i+k)%4],cx+Math.sin(k*1.7)*offset,(h-.3)*s+Math.sin(k*8+i)*offset*.72,
          cz+Math.cos(k+i)*offset,scale*1.13,scale*.93,scale,k,i,i+k)
      }
    }
    for (let i = 0; i < 11; i++) {
      leaf(greens[i%3],x+Math.sin(i*2.4)*.57,.014,z+Math.cos(i*2.4)*.57,.62,.6,.54,0,i,i)
    }
  }
  tree(-2.35,.17,1.34,false)
  tree(-2.68,9.4,.87,true)
  tree(1.18,-1.63,1.12,true)
  tree(12.5,-1.25,1.42,false)
  tree(17.28,1.65,1.24,true)
  tree(17.47,10.21,.92,false)
  tree(8.44,11.5,.5,true)
  function pool(x, y, z, radius) {
    for (let i = 1; i <= 6; i++) spill(amber, x,y,z,radius*i/3,.002,radius*i/3)
  }
  for (const x of [-2.06,17.19]) {
    pool(x,-.165,14.6,1.77)
    post(graphite,x,1.53,12.88,.096,3.29,.096)
    post(graphite,x,.12,12.88,.18,.46,.18)
    box(graphite,x,3.17,13.33,.18,.11,1.03)
    bulb(amber,x,3.1,13.49,.175,.06,.64)
  }
  for (const x of [-2.05,4.38,6.59,11.09,16.15]) {
    pool(x,-.156,11.84,.67)
    box(graphite,x,.12,11.84,.115,.55,.115)
    bulb(amber,x,.407,11.84,.124,.13,.124)
    box(graphite,x,.489,11.84,.144,.039,.144)
  }
}

function garageShell(p) {
  const { box, bulb } = p
  box('#6e6965',13.6,-.135,5.11,4.4,.18,6.21)
  box('#423c37',13.6,1.2,2.133,3.84,2.44,.08)
  for (let i = 0; i < 23; i++) box(i%3 ? '#805837' : '#926744',15.479,1.162,2.31+i*.25,.06,2.39,.079)
  for (const x of [12.39,14.82]) box('#debd8a',x,-.041,5.49,.035,.006,4.89)
  box('#35332f',13.6,-.035,8.09,3.69,.012,.096)
  for (let i = 0; i < 19; i++) box('#746963',11.91+i*.187,-.027,8.09,.027,.005,.078)
  box(plaster,13.6,1.25,2,4.4,2.6,.22)
  box(plaster,15.67,1.25,5.1,.26,2.6,6.2)
  box(plaster,11.57,1.25,5.1,.27,2.6,6.2)
  box(graphite,13.6,2.46,8.15,3.81,.27,.27)
  box(plaster,13.65,2.706,5.32,4.76,.28,7.02)
  box(graphite,13.65,2.52,5.32,4.77,.098,7.04)
  for (const x of [11.59,15.67]) {
    box(graphite,x,1.215,8.29,.31,2.52,.18)
    bulb(amber,x,1.65,8.394,.066,.91,.046)
  }
  bulb(amber,13.6,2.49,8.859,4.27,.048,.051)
  glazing(p,15.84,bay,2,6.59,4,true,.95)
  for (const z of [2,8.59]) glazing(p,11.58,bay,z,4.26,3,false,.95)
  // Slatted pergola over the rear half of the roof garden.
  for (const z of [2.22,5.65]) {
    box(graphite,15.71,3.89,z,.108,2.1,.108)
    box(graphite,13.74,4.93,z,4.23,.11,.14)
  }
  for (let i = 0; i < 18; i++) box(oak,11.87+i*.232,5.05,3.97,.105,.16,3.93)
}

function property() {
  const p = parts()
  villa(p)
  garden(p)
  garageShell(p)
  return p.groups
}

export function Estate({ hour, motion, garage, onGarage, solarKW, lightsOn }) {
  const night = Math.max(0, 1 - lightAt(hour).sun * 3)
  const groups = useMemo(property, [])
  const producing = solarKW > 0
  const panels = useMemo(() => solar(producing), [producing])
  return <>
    <Structure groups={groups} night={night} lightsOn={lightsOn} />
    <Structure groups={panels} />
    <Garage {...{garage, motion, onGarage}} />
    <pointLight position={[5.5,2.29,9.37]} color={amber} distance={6} intensity={night*9} />
    <pointLight position={[.5,1.9,8.68]} color={amber} distance={4.5} intensity={night*7.5} />
    <pointLight position={[12.9,2.05,8.2]} color={amber} distance={5.2} intensity={night*8} />
  </>
}
