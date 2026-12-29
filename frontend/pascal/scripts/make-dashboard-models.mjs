import { writeFile } from 'node:fs/promises'
import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => { this.result = result; this.onloadend() })
  }
}

const exporter = new GLTFExporter()
async function save(name, assemble) {
  const group = new Group()
  function box(x, y, z, w, h, d, color, metalness = 0) {
    const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({
      color: new Color(color), roughness: .65, metalness,
    }))
    mesh.position.set(x, y, z)
    group.add(mesh)
  }
  assemble(box)
  const data = await exporter.parseAsync(group, { binary: true })
  await writeFile(new URL(`../public/models/${name}.glb`, import.meta.url), Buffer.from(data))
}

await save('demo-bed', (box) => {
  box(0, .18, 0, 1.68, .27, 2.18, '#795441')
  box(0, .53, -.99, 1.68, 1.06, .15, '#a87958')
  box(0, .38, .04, 1.58, .18, 1.97, '#f5efe1')
  box(0, .48, .36, 1.6, .12, 1.48, '#70928b')
  box(0, .54, -.32, 1.6, .045, .14, '#a4bab0')
  for (const x of [-.4, .4]) box(x, .54, -.67, .64, .14, .39, '#fff9ee')
  for (const x of [-.72, .72]) for (const z of [-.85, .85]) box(x, .065, z, .13, .13, .13, '#664e42')
})
await save('demo-kitchen', (box) => {
  for (const x of [-.81, 0, .81]) {
    box(x, .44, -.02, .79, .84, .58, '#c3aaa0')
    box(x, .49, .277, .75, .68, .04, '#e4dacb')
    box(x, .65, .311, .18, .02, .025, '#846d4d', .6)
  }
  box(0, .86, -.005, 2.46, .085, .66, '#a7a69f')
  box(-.79, .906, 0, .53, .018, .38, '#354448')
  for (const x of [-.92, -.67]) for (const z of [-.105, .105]) box(x, .924, z, .15, .015, .135, '#545e62')
  box(.72, .915, 0, .57, .045, .39, '#c4cacc', .55)
  box(.72, .942, 0, .43, .018, .28, '#71868f', .5)
  box(.72, 1.03, -.175, .04, .24, .045, '#c5cfd2', .75)
  box(.72, 1.13, -.09, .04, .045, .19, '#c5cfd2', .75)
})
await save('demo-media-console', (box) => {
  box(0, .29, 0, 1.7, .36, .44, '#8c6449')
  box(0, .3, .231, .7, .28, .034, '#a77b57')
  for (const x of [-.63, .63]) {
    box(x, .30, .231, .42, .28, .034, '#ae8461')
    box(x, .057, 0, .09, .114, .3, '#34413d')
  }
})

await save('demo-sofa', (box) => {
  box(0, .27, 0, 2.46, .29, .94, '#55746a')
  box(0, .63, -.399, 2.40, .54, .22, '#688478')
  for (const x of [-1.13, 1.13]) {
    box(x, .52, .025, .22, .37, .88, '#648277')
    for (const z of [-.35, .34]) box(x, .074, z, .1, .148, .11, '#644a35')
  }
  for (const x of [-.66, 0, .66]) {
    box(x, .429, .054, .645, .16, .72, '#789389')
    box(x, .69, -.267, .63, .335, .15, '#809c8d')
  }
  box(-.80, .651, -.214, .32, .315, .17, '#c59870')
  box(.80, .651, -.214, .31, .315, .17, '#eadfbe')
})
await save('demo-desk', (box) => {
  box(0, .724, 0, 1.54, .072, .68, '#a57550')
  for (const x of [-.69, .69]) for (const z of [-.25, .25]) box(x, .344, z, .058, .688, .058, '#655343')
  box(.48, .58, 0, .44, .16, .58, '#b48560')
  box(.48, .574, .306, .14, .019, .021, '#4c5550', .45)
  box(-.30, .775, -.104, .39, .018, .255, '#676e6c', .22)
  box(-.30, .90, -.228, .39, .25, .028, '#3a4b4e', .19)
  box(.29, .774, .12, .23, .025, .16, '#dbcaac')
})
await save('demo-bookcase', (box) => {
  const wood = '#a67955'
  for (const x of [-.58, .58]) box(x, .91, 0, .045, 1.82, .34, wood)
  box(0, .91, -.145, 1.15, 1.78, .045, '#886247')
  for (let i = 0; i < 5; i++) box(0, .11 + i * .42, 0, 1.18, .046, .34, wood)
  const books = ['#899a84', '#bc8a66', '#7192a0', '#e0cd99', '#976960']
  for (let shelf = 0; shelf < 4; shelf++) for (let n = 0; n < 8; n++) {
    if ((n + shelf * 2) % 5 === 0) continue
    const h = .17 + (n * 13 % 6) * .025
    box(-.48 + n * .128, .133 + shelf * .42 + h / 2, .012, .075 + (n % 3) * .014, h, .215, books[(shelf + n) % books.length])
  }
})
await save('demo-dining-table', (box) => {
  box(0, .735, 0, 1.25, .055, .77, '#b68759')
  for (const x of [-.51, .51]) for (const z of [-.29, .29]) box(x, .355, z, .065, .71, .065, '#775843')
  box(.18, .778, .02, .27, .026, .17, '#d6c9aa')
})
await save('demo-chair', (box) => {
  for (const x of [-.22, .22]) for (const z of [-.22, .22]) box(x, .235, z, .046, .47, .046, '#665447')
  box(0, .46, .015, .48, .10, .48, '#749386')
  for (const x of [-.22, .22]) box(x, .68, -.218, .046, .38, .046, '#69574a')
  box(0, .793, -.218, .48, .18, .068, '#8da99b')
})

await save('demo-sideboard', (box) => {
  box(0, .49, 0, 1.28, .78, .36, '#957057')
  box(0, .885, 0, 1.29, .048, .38, '#b58563')
  for (const x of [-.42, 0, .42]) {
    box(x, .50, .187, .40, .69, .03, '#b79776')
    box(x + .12, .59, .214, .025, .13, .024, '#655a46', .6)
  }
  for (const x of [-.49,.49]) box(x, .06, 0, .09, .12, .31, '#685747')
})
await save('demo-print', (box) => {
  box(0, .29, 0, .82, .58, .043, '#8e6242')
  box(0, .29, .024, .755, .515, .009, '#f0dec0')
  box(-.10, .13, .03, .51, .16, .009, '#7e9b8e')
  box(.15, .29, .031, .23, .31, .009, '#bf8c6f')
  box(-.15, .40, .033, .20, .18, .008, '#d9b872')
})
await save('demo-poster', (box) => {
  box(0, .32, 0, .49, .64, .035, '#344849')
  box(0, .32, .021, .443, .589, .009, '#ddd7c7')
  box(0, .36, .027, .27, .37, .009, '#90aba0')
  box(.067, .36, .034, .105, .23, .009, '#bd8364')
  for (let y = .10; y < .16; y += .022) box(-.05, y, .033, .19, .008, .008, '#546e65')
})
await save('demo-basin', (box) => {
  box(0, .43, -.02, .86, .78, .47, '#a38d74')
  box(0, .84, 0, .88, .08, .51, '#e8e9df')
  box(0, .89, .035, .55, .025, .31, '#c6d6d4')
  box(0, .904, .035, .43, .012, .22, '#89a3a8')
  box(0, .979, -.155, .035, .16, .035, '#aab9b9', .77)
  box(0, 1.03, -.09, .034, .035, .15, '#aab9b9', .77)
  box(0, 1.285, -.22, .63, .53, .045, '#6b807b', .48)
  box(0, 1.285, -.19, .585, .49, .018, '#c0d2d5', .62)
})
await save('demo-toilet', (box) => {
  box(0, .27, .09, .37, .42, .46, '#e8ece6')
  box(0, .54, -.235, .44, .46, .21, '#f2f2e8')
  box(0, .49, .085, .44, .065, .50, '#f7f7ef')
  box(0, .525, .09, .31, .012, .34, '#bbc9c7')
})
await save('demo-shower', (box) => {
  box(0, .042, 0, .91, .084, .92, '#d5dfd9')
  for (const x of [-.43, .43]) box(x, .9, -.432, .045, 1.8, .042, '#8fa3a5', .5)
  box(0, 1.78, -.432, .91, .035, .041, '#8fa3a5', .5)
  box(-.40, .92, -.367, .033, 1.34, .036, '#bcc8c7', .74)
  box(-.40, 1.55, -.26, .18, .034, .22, '#bcc8c7', .74)
  box(.08, .089, .11, .13, .018, .13, '#a2b2ae', .5)
})
await save('demo-single-bed', (box) => {
  box(0, .185, 0, 1.03, .29, 1.98, '#967456')
  box(0, .45, -.94, 1.03, .9, .11, '#ad8b69')
  box(0, .375, .025, .94, .15, 1.87, '#f3ede0')
  box(0, .47, .28, .97, .1, 1.36, '#b29581')
  box(0, .53, -.61, .63, .13, .38, '#fff2da')
})
