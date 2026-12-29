// Original pleated fabric with a bronze rail. metres, Y up, ground-centred.
import { writeFile } from 'node:fs/promises'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import sharp from 'sharp'

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
const group = new Group()
function part(name, size, position, color) {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({color}))
  mesh.name = name
  mesh.position.set(...position)
  group.add(mesh)
}
part('Rail',[1.6,.05,.12],[0,1.775,0],'#806447')
const fabric = ['#42766e','#79a99a','#94bdac','#5b8878']
let image = '<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg">'
for (let i=0;i<32;i++) {
  const x = -.775 + .05*i
  part('Pleat_'+i,[.05,1.75,.03],[x,.875,.022*Math.sin(i*Math.PI/2)],fabric[i%4])
  image += `<rect x="${32+6*i}" y="23" width="6" height="${204+2*Math.sin(i*Math.PI/2)}" fill="${fabric[i%4]}"/>`
}
image+='<rect x="24" y="17" width="208" height="9" rx="4" fill="#806447"/></svg>'
const data = await new GLTFExporter().parseAsync(group,{binary:true})
await writeFile('public/models/wall-curtain.glb',Buffer.from(data))
await sharp(Buffer.from(image)).webp({lossless:true}).toFile('public/thumbnails/wall-curtain.webp')
