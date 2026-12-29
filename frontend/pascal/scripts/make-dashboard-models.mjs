// Dimensions are metres. Front is +Z. Bake parts by finish to limit draw calls.
import { writeFile } from 'node:fs/promises'
import {
  Box3, BoxGeometry, CatmullRomCurve3, CylinderGeometry, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, TubeGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { demoAssets } from '../app/demo-assets.mjs'

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => { this.result = result; this.onloadend() })
  }
}

const oak = '#cb9463', walnut = '#885435', ink = '#273446', brass = '#cf9b55'
const ivory = '#fffbef', linen = '#e4d3bc', blue = '#465e80', clay = '#cf6840', glass = '#99cbd5'
const sides = [-1, 1]
const parts = new Map()
function part(geometry, color, x, y, z, pitch = 0, roll = 0) {
  geometry.rotateX(pitch).rotateZ(roll).translate(x, y, z)
  if (!parts.has(color)) parts.set(color, [])
  parts.get(color).push(geometry.index ? geometry : mergeVertices(geometry))
}

function box(x, y, z, w, h, d, color, radius = 0, pitch = 0, roll = 0) {
  const shape = radius ? new RoundedBoxGeometry(w, h, d, radius > .04 ? 3 : 1, radius) : new BoxGeometry(w, h, d)
  part(shape, color, x, y, z, pitch, roll)
}

function round(x, y, z, r, h, color, base = r, pitch = 0) {
  part(new CylinderGeometry(r, base, h, 28), color, x, y, z, pitch)
}

function pipe(points, radius, color) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
  part(new TubeGeometry(curve, 20, radius, 8), color, 0, 0, 0)
}

async function save(id, assemble) {
  parts.clear()
  assemble()
  const group = new Group()
  for (const [color, shapes] of parts) {
    const wood = color === oak || color === walnut
    const material = new MeshStandardMaterial({
      color, name: wood ? 'Timber' : 'Matte', roughness: wood ? .53 : .81,
      transparent: color === glass, opacity: color === glass ? .21 : 1,
    })
    group.add(new Mesh(mergeGeometries(shapes), material))
  }
  const bounds = new Box3().setFromObject(group, true)
  const center = bounds.getCenter(new Vector3())
  const dimensions = demoAssets.find(asset => asset.id === 'demo-' + id).dimensions
  const scale = new Vector3(...dimensions).divide(bounds.getSize(new Vector3()))
  for (const { geometry } of group.children) {
    geometry.translate(-center.x, -bounds.min.y, -center.z).scale(...scale.toArray())
  }
  const data = await new GLTFExporter().parseAsync(group, { binary: true })
  await writeFile(new URL('../public/models/demo-' + id + '.glb', import.meta.url), Buffer.from(data))
}

function legs(x, z, height) {
  for (const a of sides) for (const b of sides) round(a*x, height/2, b*z, .038, height, walnut, .024)
}

// Flatten a soft superellipsoid into piped cushions with pinched corners.
function pillow(x, y, z, w, h, d, color, tilt = 0, roll = 0) {
  const shape = new SphereGeometry(1, 24, 16)
  const pos = shape.attributes.position
  const curve = n => Math.abs(n) < .00001 ? 0 : Math.sign(n) * Math.abs(n) ** .52
  for (let i = 0; i < pos.count; i++) {
    const a = curve(pos.getX(i)), b = curve(pos.getY(i)), c = curve(pos.getZ(i))
    pos.setXYZ(i, a*w*.5, b*h*.5, c*d*.5*(1 - .55*a*a*b*b))
  }
  shape.computeVertexNormals()
  part(shape, color, x, y, z, tilt, roll)
}

await save('sofa', () => {
  legs(1.06, .32, .17)
  box(0, .19, 0, 2.34, .09, .84, walnut, .025)
  box(0, .29, 0, 2.43, .19, .92, '#354967', .07)
  box(0, .56, -.38, 2.4, .54, .19, blue, .068, -.09)
  for (const n of [-1, 0, 1]) {
    box(n*.696, .45, .065, .69, .19, .8, '#768ca8', .082)
    pillow(n*.696, .68, -.242, .717, .53, .26, '#677e9e', -.20)
  }
  for (const n of sides) {
    box(n*1.145, .475, 0, .17, .49, .94, blue, .075)
    pillow(n*.86, .709, .008, .41, .41, .19, n < 0 ? clay : linen, -.29, n*.22)
  }
  pillow(-.56, .65, .105, .39, .245, .16, '#e9b868', -.28, -.07)
})

function bed(single) {
  const w = single ? 1.03 : 1.68
  const fabric = single ? '#be744e' : '#6586a2'
  legs(w/2-.12, .86, .22)
  box(0, .245, 0, w, .224, 2.18, walnut, .045)
  box(0, .55, -1, w, 1.02, .17, oak, .053)
  const channels = single ? 6 : 10
  for (let i=0; i<channels; i++) {
    const step = (w-.08)/channels
    box((i-(channels-1)/2)*step, .74, -.905, step-.004, .58, .135, linen, .046)
  }
  box(0, .435, .055, w-.044, .246, 1.97, ivory, .095)
  for (const n of single ? [0] : sides) {
    pillow(n*.394, .625, -.615, .74, .216, .463, ivory, .21)
    pillow(n*.334, .677, -.438, .53, .187, .31, single ? '#e5b486' : '#c7d6e1', .39)
  }
  box(0, .545, .37, w-.008, .194, 1.47, ivory, .09)
  box(0, .63, -.235, w-.02, .092, .24, '#eaddcb', .045)
  // Folded throw. Follow the curved edge of the duvet down both sides.
  const path = [[-w/2-.024,.32],[-w/2-.02,.57],[-w/2+.014,.63],[-w/2+.08,.661],
    [0,.664],[w/2-.08,.661],[w/2-.014,.63],[w/2+.02,.57],[w/2+.024,.32]]
  for (let i=0; i<32; i++) {
    const wave = .006*Math.sin(i*1.18)
    pipe(path.map(([x,y]) => [x,y+wave,.406+i*.016]), .014, [3,5,26,28].includes(i) ? linen : fabric)
  }
}

await save('bed', () => bed(false))
await save('single-bed', () => bed(true))

function tap(x, y, z) {
  pipe([[x,y,z],[x,y+.204,z],[x,y+.245,z+.08],[x,y+.224,z+.156],[x,y+.17,z+.164]], .015, ink)
}

await save('kitchen', () => {
  box(0, .42, -.015, 2.38, .84, .56, ink)
  for (let i=-1; i<=1; i++) {
    for (let j=0; j<3; j++) {
      box(i*.81, .215+j*.246, .28, .8, .237, .07, i ? '#d0d5ce' : oak, .012)
      box(i*.81, .3+j*.246, .322, .28, .016, .021, ink)
    }
  }
  box(0,.868,0,2.46,.07,.66,ivory,.018)
  box(-.78,.913,0,.62,.025,.49,ink,.012)
  for (const x of [-.93,-.63]) for (const z of [-.12,.12]) {
    round(x,.929,z,.097,.008,'#889299')
    round(x,.934,z,.086,.006,ink)
  }
  box(.72,.912,.044,.584,.045,.405,'#a6b0ab',.022)
  box(.72,.937,.044,.53,.012,.36,'#66777e',.006)
  round(.72,.945,.024,.037,.006,ink)
  tap(.72,.904,-.223)
  box(-.04,.921,.022,.396,.028,.292,oak,.012)
  for (const n of sides) round(n*.069,.991,-.19,.045,.18,n<0 ? walnut : ink)
})

await save('dining-table', () => {
  legs(.52,.27,.69)
  box(0,.684,0,1.1,.083,.597,walnut,.02)
  box(0,.747,0,1.25,.075,.77,oak,.036)
  box(0,.789,0,.466,.005,.765,linen)
  for (const n of sides) {
    round(0,.798,n*.22,.122,.017,ivory,.105)
    round(0,.81,n*.22,.088,.009,'#b6c7d0')
    round(n*.274,.831,n*.255,.042,.087,blue)
    for (const x of [-.165,.165]) box(x,.799,n*.225,.016,.012,.156,ink,.006)
  }
  round(0,.817,0,.107,.057,clay,.068)
  for (const n of [-1,0,1]) round(n*.05,.851,0,.026,.05,'#eab046')
})

await save('desk', () => {
  legs(.678,.26,.728)
  box(.48,.574,0,.464,.24,.585,oak,.02)
  box(.48,.575,.302,.188,.018,.025,ink)
  box(0,.736,0,1.54,.061,.68,oak,.02)
  box(.04,.776,-.16,.231,.02,.143,ink,.01)
  box(.04,.849,-.168,.052,.14,.037,ink)
  box(.04,.973,-.153,.606,.334,.035,ink,.015,-.12)
  box(.04,.975,-.137,.574,.30,.008,'#5678a3',.003,-.12)
  box(.04,.788,.128,.389,.034,.147,ivory,.015)
  for (let row=0;row<4;row++) box(.04,.806,.084+row*.029,.36,.005,.009,'#a6b1ba')
  pillow(.354,.79,.128,.072,.048,.107,ink)
  for (let n=0;n<3;n++) box(.579,.786+n*.037,-.12,.202,.034,.298,[blue,ivory,clay][n])
})

function cabinet(width, height) {
  legs(width/2-.08,.139,.164)
  box(0,height/2+.06,0,width,height-.18,.388,walnut,.018)
  box(0,height-.017,0,width,.034,.43,oak,.014)
  for (const n of sides) {
    box(n*width*.336,height*.5+.077,.2,width*.319,height-.24,.021,oak)
    for (let i=-5;i<=5;i++) box(n*width*.336+i*width*.027,height*.5+.077,.221,.018,height-.24,.019,walnut)
  }
  box(0,height*.5+.077,.197,width*.322,height-.23,.01,ink)
  for (let i=0;i<3;i++) box(-.054,.224+i*.044,.214,width*.182,.039,.048,[blue,clay,linen][i])
}

await save('media-console', () => cabinet(1.7,.47))
await save('sideboard', () => cabinet(1.28,.91))
await save('bookcase', () => {
  box(0,.91,-.156,1.204,1.82,.022,walnut)
  for (const x of [-.583,0,.583]) box(x,.91,0,.038,1.82,.34,oak)
  for (let i=0;i<=5;i++) {
    box(0,.034+i*.353,0,1.2,.042,.34,oak)
    if (i===5) break
    for (const side of sides) {
      const x = side*.289, y = .055+i*.353
      if (i===0 || (i===3 && side===1)) {
        box(x,y+.132,0,.466,.26,.3,linen,.019)
        box(x,y+.187,.152,.104,.024,.01,walnut)
      } else {
        for (let j=0;j<8;j++) {
          const h=.178+((i*13+j*17)%11)*.01
          const color = [clay,blue,linen,ink,'#859887',ivory][(i*3+j)%6]
          box(x-.218+j*.051,y+h/2,.04,.046,h,.226,color)
          box(x-.218+j*.051,y+h*.75,.154,.032,.012,.004,brass)
        }
      }
    }
  }
})

for (const id of ['poster','print']) {
  await save(id, () => {
    box(0,0,0,.82,.58,.045,walnut,.01)
    box(0,0,.023,.772,.532,.004,ivory)
    round(.12,.058,.029,.134,.004,clay,.134,Math.PI/2)
    box(-.132,-.028,.032,.243,.336,.007,blue,.003)
    round(-.132,.129,.032,.121,.007,blue,.121,Math.PI/2)
    box(.112,-.108,.038,.38,.164,.004,'#dbb172',0,0,.18)
  })
}

await save('basin', () => {
  legs(.368,.166,.33)
  box(0,.5,0,.854,.46,.47,oak,.02)
  for (const n of sides) {
    box(n*.211,.497,.236,.413,.44,.027,walnut,.012)
    box(n*.078,.586,.261,.019,.115,.022,brass)
  }
  box(0,.766,0,.88,.074,.51,ivory,.016)
  round(0,.864,.048,.19,.124,ivory,.141)
  round(0,.927,.048,.166,.006,'#c8d5d4')
  tap(0,.793,-.17)
  round(0,1.266,-.235,.285,.034,ink,.285,Math.PI/2)
  round(0,1.266,-.215,.269,.01,'#bdd1db',.269,Math.PI/2)
})

await save('toilet', () => {
  box(0,.374,-.227,.432,.748,.198,ivory,.061)
  round(0,.755,-.22,.037,.012,'#8c9fa5')
  box(0,.156,.031,.281,.312,.392,'#dee5e2',.078)
  box(0,.319,.074,.441,.193,.512,ivory,.095)
  box(0,.418,.074,.436,.033,.504,'#a5b7be',.016)
  box(0,.452,.074,.444,.046,.509,ivory,.022)
})

await save('shower', () => {
  box(0,.049,0,.92,.098,.94,ivory,.028)
  box(0,.102,0,.853,.015,.874,'#b0c4cc',.007)
  for (const z of [-.435,.435]) box(-.432,.931,z,.022,1.738,.022,ink)
  box(-.432,.939,0,.014,1.71,.846,glass)
  box(-.432,1.792,0,.026,.018,.884,ink)
  pipe([[.406,.74,-.211],[.406,1.616,-.211],[.36,1.68,-.211],[.078,1.68,-.211],[.078,1.616,-.211]],.013,ink)
  round(.078,1.612,-.211,.118,.032,ink)
  box(.41,.845,-.211,.078,.078,.243,ink,.014)
  round(.12,.116,.176,.047,.013,ink)
})

await save('laundry', () => {
  for (const n of sides) {
    const x = n*.326
    box(x,.43,0,.635,.86,.64,ivory,.028)
    box(x,.74,.322,.565,.11,.025,'#b6c4cd',.009)
    box(x+.129,.74,.34,.231,.072,.02,ink,.007)
    round(x-.174,.74,.35,.041,.026,ink,.041,Math.PI/2)
    round(x,.39,.331,.232,.045,'#aabac5',.232,Math.PI/2)
    round(x,.39,.36,.195,.03,ink,.195,Math.PI/2)
    round(x,.39,.381,.144,.015,'#52687e',.144,Math.PI/2)
  }
  box(0,.885,0,1.33,.05,.71,oak,.014)
})

await save('wardrobe', () => {
  box(0,1,0,1.81,2,.54,walnut,.012)
  for (let i=0;i<4;i++){
    const x=(i-1.5)*.447
    box(x,1,.28,.435,1.94,.05,i%3?linen:oak,.008)
    box(x+(i%2?-.181:.181),1,.323,.019,.47,.02,ink)
  }
})
