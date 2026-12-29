import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { ItemNode } from '@pascal-app/core'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { filterFurniture, furnitureAssets, furnitureTemplates } from './furniture-catalog.mjs'
import { proceduralFloorLamp } from './scene.mjs'

test('the furnished room templates use self-contained, floor-centered models at plan scale', async () => {
  const ids = new Set(furnitureAssets.map(({ id }) => id))
  assert.equal(ids.size, furnitureAssets.length)
  for (const id of ['floor-lamp', 'wall-ac', 'lounge-chair', 'coffee-table', 'rug', 'potted-plant', 'stool', 'bench']) {
    assert(ids.has(id), id)
  }
  for (const asset of furnitureAssets) {
    assert.match(asset.id, /^[a-z][a-z0-9-]*$/)
    assert(asset.name.trim(), asset.id)
    assert(asset.category.trim(), asset.id)
    assert.equal(asset.dimensions.length, 3, asset.id)
    assert(asset.dimensions.every((value) => Number.isFinite(value) && value > 0), asset.id)
    assert.match(asset.thumbnail, /^\/thumbnails\/[a-z0-9-]+\.webp$/)
    const thumbnail = await readFile(new URL(`../public${asset.thumbnail}`, import.meta.url))
    assert.equal(thumbnail.toString('ascii', 0, 4), 'RIFF', asset.id)
    assert.equal(thumbnail.toString('ascii', 8, 12), 'WEBP', asset.id)
    const parsed = ItemNode.parse({ asset }).asset
    for (const [field, value] of Object.entries(asset)) assert.deepEqual(parsed[field], value, asset.id)
  }
  const loader = new GLTFLoader().register(() => ({
    name: 'Measure geometry without decoding images',
    loadTexture: () => Promise.resolve(null),
  }))
  for (const { id, src, dimensions, scale } of [...furnitureAssets, proceduralFloorLamp]) {
    assert.match(src, /^\/models\/[a-z0-9-]+\.glb$/)
    const bytes = await readFile(new URL(`../public${src}`, import.meta.url))
    const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    assert.equal(json.buffers.length, 1)
    assert.equal(json.buffers[0].uri, undefined)
    assert(json.images?.every(({ bufferView, uri }) => Number.isInteger(bufferView) && !uri) ?? true)
    assert.equal(json.extensionsRequired, undefined)
    assert.equal(json.animations?.length ?? 0, 0)
    const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '')
    if (scale) scene.scale.fromArray(scale)
    const bounds = new Box3().setFromObject(scene, true)
    const roundMetres = (value) => Math.round(value * 1000) / 1000 + 0
    assert.deepEqual(bounds.getSize(new Vector3()).toArray().map(roundMetres), dimensions, id)
    const center = bounds.getCenter(new Vector3())
    assert.deepEqual([center.x, bounds.min.y, center.z].map(roundMetres), [0, 0, 0], id)
    if (id === 'wall-ac') {
      const blade = scene.getObjectByName('AC_Louver')
      assert(blade?.isMesh)
      const closed = new Box3().setFromObject(blade, true)
      blade.rotation.x = -Math.PI / 2
      const open = new Box3().setFromObject(blade, true)
      assert(open.max.z > closed.max.z + 0.025, 'the louver opens outward around its hinge')
    }
  }
})

test('catalog search trims and folds names and category labels and combines filters', () => {
  const chair = { name: 'Dining chair', category: 'Seating' }
  const ornament = { name: 'Miniature chair', category: 'Decor' }
  const lamp = { name: 'Floor lamp', category: 'Lighting' }
  const templates = [chair, ornament, lamp]
  assert.deepEqual(filterFurniture('  CHAIR  ', 'Seating', templates), [chair])
  assert.deepEqual(filterFurniture('chair', 'Lighting', templates), [])
  assert.deepEqual(filterFurniture(' lighting ', '', templates), [lamp])
})

test('the catalog keeps translated matches available under the same category', () => {
  assert.deepEqual(filterFurniture(' 落地灯 ', 'Lighting').map(({ id }) => id), ['floor-lamp'])
  assert.deepEqual(filterFurniture('温控').map(({ id }) => id), ['wall-ac'])
  assert.deepEqual(filterFurniture('空调', 'Lighting'), [])
})

test('the same new furniture can be found by its Chinese and English names', () => {
  for (const query of ['沙发', 'SOFA']) {
    assert.deepEqual(filterFurniture(query).map(item => item.id), ['demo-sofa'])
  }
})

test('wall artwork can load from a sample but cannot be placed on the floor', () => {
  for (const id of ['demo-print', 'demo-poster']) {
    assert.ok(furnitureAssets.some(asset => asset.id === id))
    assert.ok(!furnitureTemplates.some(asset => asset.id === id))
  }
})
