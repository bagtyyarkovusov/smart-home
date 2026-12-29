import { furnitureName, furnitureCategory } from './furniture-labels.mjs'
import { demoAssets } from './demo-assets.mjs'
import catalog from './furniture-catalog.json' with { type: 'json' }

export const furnitureAssets = [...catalog, ...demoAssets]
// The sample stores art at an explicit height. The catalog can only place
// furniture at floor level or use an asset with a supported wall mount.
export const furnitureTemplates = furnitureAssets.filter(({id}) => !['demo-poster', 'demo-print'].includes(id))
const templatesById = new Map(furnitureAssets.map((asset) => [asset.id, asset]))
export const furnitureById = (id) => templatesById.get(id)
export const floorLamp = furnitureById('floor-lamp')
export const furnitureCategories = [...new Set(furnitureTemplates.map(({ category }) => category))].sort()

export function filterFurniture(search, category = '', templates = furnitureTemplates) {
  const query = search.trim().toLowerCase()
  return templates.filter((asset) =>
    (!category || asset.category === category) &&
    [asset.name, asset.category, furnitureName(asset), furnitureName(asset, 'en'), furnitureCategory(asset.category)]
      .some((label) => label.toLowerCase().includes(query)),
  )
}
