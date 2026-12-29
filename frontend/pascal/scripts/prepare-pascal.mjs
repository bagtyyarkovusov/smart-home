import { readFile, writeFile } from 'node:fs/promises'

function replaceOnce(source, before, after, feature) {
  if (source.includes(after)) return source
  if (source.split(before).length !== 2) throw new Error(`Pascal changed. Recheck ${feature}.`)
  return source.replace(before, after)
}

async function patchPascal(relativePath, before, after, feature) {
  const path = new URL(`../node_modules/@pascal-app/${relativePath}`, import.meta.url)
  const source = await readFile(path, 'utf8')
  const patched = replaceOnce(source, before, after, feature)
  if (source !== patched) await writeFile(path, patched)
}

// The published editor ships TSX and a tsconfig that extends an unpublished
// monorepo config. Give the Next compiler the JSX setting it needs.
const path = new URL('../node_modules/@pascal-app/editor/tsconfig.json', import.meta.url)
const config = JSON.parse(await readFile(path, 'utf8'))
if (config.extends === '@pascal/typescript-config/react-library.json') {
  delete config.extends
  delete config.compilerOptions.types
  config.compilerOptions.jsx = 'react-jsx'
  await writeFile(path, JSON.stringify(config, null, 2) + '\n')
}

// Pascal stores metres. Display the item inspector's position sliders in centimetres.
const panelPath = new URL('../node_modules/@pascal-app/nodes/dist/item/panel.js', import.meta.url)
const source = await readFile(panelPath, 'utf8')
let panel = source
for (const axis of [0, 1, 2]) {
  const position = [0, 1, 2].map((index) => axis === index ? 'value' : `node.position[${index}]`)
  const field = `value: node.position[${axis}]`
  const update = `onChange: (value) => handleUpdate({ position: [${position.join(', ')}] })`
  const original = `max: node.position[${axis}] + 2, min: node.position[${axis}] - 2, ${update}, precision: 2, step: 0.01, unit: "m", ${field}`
  position[axis] = 'value / 100'
  const centimetres = `max: node.position[${axis}] * 100 + 200, min: node.position[${axis}] * 100 - 200, onChange: (value) => handleUpdate({ position: [${position.join(', ')}] }), precision: 0, step: 1, unit: "cm", ${field} * 100`
  if (panel.includes(centimetres)) continue
  if (!panel.includes(original)) throw new Error('Pascal item inspector changed. Recheck its position controls.')
  panel = panel.replace(original, centimetres)
}
panel = replaceOnce(panel, "import { AuthoredParams } from './authored-params.js';",
  "import { AuthoredParams } from './authored-params.js';\nimport { boundedAcPosition } from '../../../../../app/scene.mjs';",
  'the wall AC inspector import')
panel = replaceOnce(panel, '        useScene.getState().updateNode(selectedId, updates);', `        if (['wall-ac','wall-curtain'].includes(n.asset.id) && (updates.position || updates.scale)) {
            const wall = useScene.getState().nodes[n.parentId];
            const position = boundedAcPosition({ ...n, ...updates }, wall, updates.position ?? n.position);
            if (!position) return;
            updates = { ...updates, position };
        }
        useScene.getState().updateNode(selectedId, updates);`, 'wall AC position edits')
const depthControl = `_jsx(SliderControl, { label: _jsxs(_Fragment, { children: ["Z", _jsx("sub", { className: "ml-[1px] text-[11px] opacity-70", children: i18n._({ id: 'node.item.panel.pos', message: 'pos' }) })] })`
const rotationSection = `_jsxs(PanelSection, { title: i18n._({ id: 'node.item.panel.rotation'`
for (const control of [depthControl, rotationSection]) {
  panel = replaceOnce(panel, control, `!['wall-ac','wall-curtain'].includes(node.asset.id) && ${control}`, 'fixed wall AC controls')
}
if (source !== panel) await writeFile(panelPath, panel)

await patchPascal('nodes/dist/item/definition.edit.js',
  '            return [itemWallRotateHandle(), itemWallMoveHandle()];',
  `            return ['wall-ac','wall-curtain'].includes(node.asset.id) ? [itemWallMoveHandle()] : [itemWallRotateHandle(), itemWallMoveHandle()];`,
  'the wall AC rotation handle')

// Preview mounts a separate viewer. The host's confirmed-state scene elements belong there too.
await patchPascal('editor/src/components/editor/index.tsx',
  '      <InteractiveSystem />\n      {presentationsReady ? <ViewerPresentations /> : null}\n    </Viewer>',
  '      <InteractiveSystem />\n      {viewerSceneSlot}\n      {presentationsReady ? <ViewerPresentations /> : null}\n    </Viewer>',
  'the Preview viewer slot')

// The host drives the louver directly, so the static batch must exclude this item.
await patchPascal('nodes/dist/shared/node-batch/batchable.js',
  'excluded: (node) => Boolean(node.asset?.interactive?.effects?.some',
  "excluded: (node) => ['wall-ac','wall-curtain'].includes(node.asset?.id) || Boolean(node.asset?.interactive?.effects?.some",
  'the wall AC batching exclusion')
