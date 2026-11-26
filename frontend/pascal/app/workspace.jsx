import { ItemNode, loadPlugin, useLiveNodeOverrides, useScene } from '@pascal-app/core'
import { activateCatalogItem, applySceneGraphToEditor, cancelActiveTool, Editor, getSavedSceneDocument, isTypingTarget, isViewVisible, openEditorView, selectWallDrawVariant, useEditor, useSelection } from '@pascal-app/editor'
import { builtinPlugin } from '@pascal-app/nodes'
import { configureViewer, setSlotDefaultOverrides, useViewer } from '@pascal-app/viewer'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { confirmedStatus, DeviceControls, DevicePlan, DeviceScene, selectPlacedItem } from './device-views'
import { filterFurniture, floorLamp, furnitureById, furnitureCategories } from './furniture-catalog.mjs'
import { acDeviceId, deviceForTemplate, deviceId, findBoundItem, findWallMount, importWeek13Layout, layoutDocument, layoutId, mountedPlanPosition, proceduralFloorLamp, startingScene } from './scene.mjs'
import { api, useDevices } from './use-devices'

const endpoint = `${api}/api/layouts/${layoutId}/pascal`
const furnitureDragType = 'application/x-smart-home-furniture'
const LayoutToolsContext = createContext(null)
const sidebarTabs = [{ id: 'smart-home-layout', label: 'Layout tools', component: LayoutTools }]
const saveLabels = {
  idle: 'Ready', pending: 'Unsaved changes', saving: 'Saving…',
  saved: 'Saved', paused: 'Save paused', error: 'Save failed. Draft is still open.',
}

let plugin
export default function Workspace() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    configureViewer({ assetsBaseUrl: window.location.origin, iconsBaseUrl: '/icons' })
    // Unpainted demo rooms use solid finishes so they render without texture downloads.
    setSlotDefaultOverrides({ 'library:concrete-drywall': '#efe7da', 'library:wood-woodplank48': '#ae896d' })
    plugin ??= loadPlugin(builtinPlugin)
    plugin.then(() => setReady(true), (failure) => setError(String(failure)))
  }, [])
  if (!ready) return <p>{error || 'Loading Pascal…'}</p>
  return <DemoEditor />
}

function cancelDrawing() {
  const editor = useEditor.getState()
  if (editor.mode !== 'build' || editor.tool !== 'wall') return
  if (cancelActiveTool()) editor.setTool(null)
}

function clearCatalogItem(asset) {
  const editor = useEditor.getState()
  if (editor.selectedItem?.id === asset.id) editor.setSelectedItem(null)
}

function LayoutTools() {
  const {
    loading, hasPlan, placedTemplates, armedAsset, placementStatus, panel, setPanel,
    drawWalls, startPlacement, cancelPlacement, placeAt,
  } = useContext(LayoutToolsContext)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [templateId, setTemplateId] = useState(null)
  const searchInput = useRef(null)
  const coordinates = useRef(null)
  const results = filterFurniture(search, category)
  const template = results.find((asset) => asset.id === templateId && !placedTemplates.includes(asset.id))

  useEffect(() => {
    if (templateId && !template) setTemplateId(null)
  }, [templateId, template])

  function changeFilters(nextSearch, nextCategory) {
    if (armedAsset && !filterFurniture(nextSearch, nextCategory).includes(armedAsset)) cancelPlacement()
    setSearch(nextSearch)
    setCategory(nextCategory)
  }

  return <section className="furniture-tools" aria-label="Layout tools" onKeyDownCapture={(event) => {
    // Keep native Space activation ahead of Pascal's canvas-pan shortcut.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) event.stopPropagation()
    if (event.key === 'Escape' && armedAsset) {
      event.preventDefault()
      event.stopPropagation()
      cancelPlacement()
    }
  }}>
    <div className="layout-tool-switch" role="group" aria-label="Layout tool panels">
      {['Draw', 'Catalog'].map((name) => <button key={name} type="button" aria-pressed={panel === name}
        onClick={() => {
          if (name === 'Draw') cancelPlacement()
          else cancelDrawing()
          setPanel(name)
        }}>{name}</button>)}
    </div>
    {panel === 'Draw' ? <div className="drawing-actions">
      <button type="button" disabled={loading} onClick={() => drawWalls('walls')}>Draw wall</button>
      <button type="button" disabled={loading} onClick={() => drawWalls('rectangle')}>Draw room</button>
    </div> : <>
      <div className="catalog-filters">
        <label>Search catalog
          <input ref={searchInput} type="search" value={search}
            onChange={(event) => changeFilters(event.target.value, category)} />
        </label>
        <label>Category
          <select value={category} onChange={(event) => changeFilters(search, event.target.value)}>
            <option value="">All categories</option>
            {furnitureCategories.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <p className="catalog-count" role="status">
        {results.length ? `${results.length} ${results.length === 1 ? 'item' : 'items'}` : 'No items match your filters'}
      </p>
      <div className="catalog-results">
        {results.length ? <div className="furniture-templates">
          {results.map((asset) => {
            const unavailable = placedTemplates.includes(asset.id)
            return <button key={asset.id} type="button" aria-label={asset.name} aria-pressed={template === asset}
              disabled={loading || Boolean(unavailable)} draggable={!loading && !unavailable}
              aria-description={unavailable ? 'Already in layout' : asset.attachTo ? 'Mounts on a wall' : undefined}
              onDragStart={(event) => {
                cancelPlacement()
                setTemplateId(asset.id)
                event.dataTransfer.setData(furnitureDragType, asset.id)
                event.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={(event) => {
                setTemplateId(asset.id)
                if (event.detail === 0) {
                  cancelPlacement()
                  coordinates.current.focus()
                } else startPlacement(asset)
              }}>
              <span className="catalog-thumbnail">
                <img src={asset.thumbnail} alt="" draggable={false}
                  onError={(event) => { event.currentTarget.hidden = true }} />
              </span>
              <span>{asset.name}</span>
              {unavailable && <small>Already in layout</small>}
            </button>
          })}
        </div> : <button type="button" onClick={() => {
          changeFilters('', '')
          searchInput.current.focus()
        }}>Clear filters</button>}
      </div>
      <p className="catalog-placement-status" role="status">
        {placementStatus || (armedAsset
          ? (armedAsset.attachTo ? 'Click the side of a wall to mount the AC. Esc to cancel.'
            : `Click the plan to place ${armedAsset.name}. Esc to cancel.`)
          : 'Click a tile, then the plan. Or drag a tile onto the plan.')}
      </p>
      {!hasPlan && <button type="button" onClick={() => openEditorView('2d')}>Open 2D plan</button>}
      <form className="catalog-coordinates" onSubmit={(event) => {
        event.preventDefault()
        const fields = event.currentTarget.elements
        if (template) placeAt(template, fields.x.valueAsNumber / 100, fields.z.valueAsNumber / 100)
      }}>
        <p>{template?.attachTo ? 'Enter a point near the wall face you want to use.'
          : template ? `Coordinates · ${template.name}` : 'Choose an item to place at coordinates.'}</p>
        <label>X (cm)<input ref={coordinates} name="x" type="number" step="any" defaultValue="0" required /></label>
        <label>Z (cm)<input name="z" type="number" step="any" defaultValue="0" required /></label>
        <button disabled={loading || !template}>Place at coordinates</button>
      </form>
    </>}
  </section>
}

function DemoEditor() {
  const wallMode = useViewer((viewer) => viewer.wallMode)
  const devices = useDevices()
  const lamp = devices.device(deviceId)
  const ac = devices.device(acDeviceId)
  // Keep deleted bindings in memory so Pascal's undo can restore the same ID.
  const [bindings, setBindings] = useState({})
  const bindingRef = useRef({})
  const writes = useRef(Promise.resolve())
  const [saveStatus, setSaveStatus] = useState('idle')
  const [hasSaved, setHasSaved] = useState(false)
  const [importError, setImportError] = useState('')
  const importInput = useRef(null)
  const placement = useRef(null)
  const [wallPlacement, setWallPlacement] = useState(null)
  const [placementStatus, setPlacementStatus] = useState('')
  const [panel, setPanel] = useState('Draw')
  const [loading, setLoading] = useState(true)
  const { selectedNode } = useSelection()
  const boundItem = useScene((scene) => findBoundItem(scene.nodes, bindings, deviceId))
  const boundAc = useScene((scene) => findBoundItem(scene.nodes, bindings, acDeviceId))
  const acWall = useScene((scene) => boundAc && scene.nodes[boundAc.parentId])
  const placedDevices = [[boundItem, deviceId, lamp], [boundAc, acDeviceId, ac]].filter(([item]) => item)
  const placedTemplates = placedDevices.map(([item]) => item.asset.id)
  const selectedDevice = placedDevices.find(([item]) => item.id === selectedNode?.id)
  const boundItemId = boundItem?.id
  const boundAssetSrc = boundItem?.asset.src
  const hasRoom = useScene((scene) => Object.values(scene.nodes).some((node) => node.type === 'zone'))
  const hasGeometry = useScene((scene) => Object.values(scene.nodes).some(
    (node) => !['site', 'building', 'level'].includes(node.type),
  ))
  const mode = useEditor((editor) => editor.mode)
  const tool = useEditor((editor) => editor.tool)
  const activeItem = useEditor((editor) => editor.selectedItem)
  const hasPlan = useEditor((editor) => isViewVisible(editor, '2d'))
  const placingItem = mode === 'build' && tool === 'item'
  const armedAsset = wallPlacement ??
    (placingItem && activeItem?.id === placement.current?.asset.id ? placement.current?.asset : null)
  const drawing = mode === 'build' && tool === 'wall'

  function updateBindings(next) {
    bindingRef.current = next
    setBindings(next)
  }

  useEffect(() => {
    function handleWorkspaceKeys(event) {
      if (event.key === 'Escape' && wallPlacement) {
        setWallPlacement(null)
        setPlacementStatus('Placement canceled.')
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || isTypingTarget(event.target)) return
      const key = event.key.toLowerCase()
      if ((key === 'r' || key === 't') && boundAc?.id && useViewer.getState().selection.selectedIds.includes(boundAc.id)) {
        event.preventDefault()
        return
      }
      if (event.key !== 'f') return
      event.preventDefault()
      cancelDrawing()
      useEditor.getState().setActiveSidebarPanel(sidebarTabs[0].id)
      setPanel('Catalog')
    }
    window.addEventListener('keydown', handleWorkspaceKeys, true)
    return () => window.removeEventListener('keydown', handleWorkspaceKeys, true)
  }, [boundAc?.id, wallPlacement])

  useEffect(() => {
    if (boundAssetSrc !== floorLamp.src) return
    let stopKeepingFallback
    function keepFallback(overrides) {
      if (overrides.get(boundItemId)?.asset !== proceduralFloorLamp) {
        overrides.set(boundItemId, { asset: proceduralFloorLamp })
      }
    }
    function onLoadFailure(viewer) {
      if (stopKeepingFallback || !viewer.itemLoadFailures[boundItemId]) return
      // Pascal clears the live overrides when a gesture commits. Restore only our asset field.
      stopKeepingFallback = useLiveNodeOverrides.subscribe(keepFallback)
      keepFallback(useLiveNodeOverrides.getState())
    }
    const stopWatching = useViewer.subscribe(onLoadFailure)
    onLoadFailure(useViewer.getState())
    return () => {
      stopWatching()
      stopKeepingFallback?.()
      const overrides = useLiveNodeOverrides.getState()
      if (overrides.get(boundItemId)?.asset === proceduralFloorLamp) {
        overrides.clearFields(boundItemId, ['asset'])
      }
    }
  }, [boundItemId, boundAssetSrc])

  useEffect(() => useEditor.subscribe((editor) => {
    if (placement.current && editor.mode === 'build' && editor.tool === 'item' &&
        editor.selectedItem?.id === placement.current.asset.id && editor.continuationByContext.point !== 'once') {
      editor.setContinuation('point', 'once')
    }
  }), [])

  async function importLayout(event) {
    const [file] = event.target.files
    event.target.value = ''
    if (!file) return
    try {
      const { scene, bindings: importedBindings } = importWeek13Layout(JSON.parse(await file.text()))
      cancelPlacement()
      applySceneGraphToEditor(scene)
      updateBindings(importedBindings)
      setSaveStatus('pending')
      setImportError('')
    } catch {
      setImportError('Could not import this file. Choose a valid Week 13 layout JSON.')
    }
  }

  function drawWalls(variant) {
    cancelPlacement()
    cancelDrawing()
    setPanel('Draw')
    openEditorView('2d')
    selectWallDrawVariant(variant)
    useEditor.getState().setTool('wall')
  }

  function canPlace(asset) {
    const device = deviceForTemplate(asset.id)
    return !loading && (!device ||
      !findBoundItem(useScene.getState().nodes, bindingRef.current, device))
  }

  function cancelPlacement() {
    if (wallPlacement) {
      setWallPlacement(null)
      setPlacementStatus('Placement canceled.')
    }
    if (!placement.current) return
    const { asset } = placement.current
    placement.current = null
    const editor = useEditor.getState()
    if (editor.mode === 'build' && editor.tool === 'item' && editor.selectedItem?.id === asset.id) {
      cancelActiveTool()
    }
    clearCatalogItem(asset)
    setPlacementStatus('Placement canceled.')
  }

  function startPlacement(asset) {
    cancelPlacement()
    if (!canPlace(asset)) return
    openEditorView('2d')
    if (asset.attachTo === 'wall-side') {
      useEditor.getState().setMode('select')
      setWallPlacement(asset)
      setPlacementStatus('')
      return
    }
    // Pascal's item placement tool runs in the 3D pane and accepts plan clicks.
    openEditorView('3d', { beside: true })
    placement.current = { asset, previousNodes: useScene.getState().nodes }
    useEditor.getState().setContinuation('point', 'once')
    setPlacementStatus('')
    activateCatalogItem(asset)
  }

  function bindItem(item) {
    const device = deviceForTemplate(item.asset.id)
    if (!device) return
    updateBindings({ ...bindingRef.current, [item.id]: device })
    setSaveStatus('pending')
  }

  function placeAt(asset, x, z) {
    const scene = useScene.getState()
    const levelId = useViewer.getState().selection.levelId ??
      Object.values(scene.nodes).find(({ type }) => type === 'level')?.id
    if (!levelId || !canPlace(asset) || !Number.isFinite(x) || !Number.isFinite(z)) return
    const mount = asset.attachTo === 'wall-side' ? findWallMount(scene.nodes, levelId, asset, x, z) : null
    if (asset.attachTo && !mount) {
      setPlacementStatus('Choose a point near a straight wall wide enough for the AC.')
      return
    }
    cancelPlacement()
    useEditor.getState().setMode('select')
    const item = ItemNode.parse({ asset, name: asset.name, position: [x, 0, z], ...mount })
    scene.createNode(item, mount?.parentId ?? levelId)
    bindItem(item)
    selectPlacedItem(item.id)
    setPlacementStatus(`${asset.name} placed.`)
  }

  function floorplanPoint(event) {
    const matrix = event.target.closest('svg')?.querySelector('[data-floorplan-scene]')?.getScreenCTM()
    return matrix && new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  }

  function placeOnWall(event) {
    if (!wallPlacement || event.button !== 0) return
    const point = floorplanPoint(event)
    if (!point) return
    event.preventDefault()
    event.stopPropagation()
    placeAt(wallPlacement, point.x, point.y)
  }

  function acceptFurnitureDrop(event) {
    if (loading || !event.dataTransfer.types.includes(furnitureDragType)) return
    const point = floorplanPoint(event)
    if (!point) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    if (event.type === 'drop') {
      const asset = furnitureById(event.dataTransfer.getData(furnitureDragType))
      if (!asset) return
      placeAt(asset, point.x, point.y)
    }
  }

  useEffect(() => {
    const intent = placement.current
    if (!intent) return
    if (placingItem && activeItem?.id === intent.asset.id) {
      if (!hasPlan || (intent.asset.id === floorLamp.id && boundItem)) cancelPlacement()
      return
    }
    placement.current = null
    clearCatalogItem(intent.asset)
    // Pascal selects the committed node before exiting its once-only tool.
    if (mode === 'select' && selectedNode?.type === 'item' &&
        selectedNode.asset.id === intent.asset.id && !intent.previousNodes[selectedNode.id]) {
      bindItem(selectedNode)
      setPlacementStatus(`${intent.asset.name} placed.`)
    } else {
      setPlacementStatus('Placement canceled.')
    }
  }, [placingItem, activeItem, hasPlan, boundItem, mode, selectedNode])

  const load = useCallback(async () => {
    const response = await fetch(endpoint, { cache: 'no-store' })
    const document = response.ok ? await response.json() : null
    if (!response.ok && response.status !== 404) {
      throw new Error(`Load HTTP ${response.status}`)
    }
    setHasSaved(Boolean(document))
    updateBindings(document?.bindings ?? {})
    openEditorView('2d')
    return document?.scene ?? startingScene()
  }, [])

  const save = useCallback((scene, options) => {
    const body = JSON.stringify(layoutDocument(scene, bindingRef.current))
    const write = writes.current.catch(() => {}).then(async () => {
      const response = await fetch(endpoint, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
        keepalive: options?.keepalive && body.length < 48_000,
      })
      if (!response.ok) throw new Error(`Save HTTP ${response.status}`)
      setHasSaved(true)
    })
    writes.current = write
    return write
  }, [])

  async function saveNow() {
    setSaveStatus('saving')
    try {
      await save(getSavedSceneDocument())
      setSaveStatus('saved')
    } catch {
      setSaveStatus('error')
    }
  }

  return <main className="workspace">
    <header className="host-bar">
      <strong>Smart Home</strong>
      {!hasGeometry && <>
        <button disabled={loading} onClick={() => importInput.current.click()}>Import Week 13 layout</button>
        <input ref={importInput} type="file" hidden accept=".json,application/json" onChange={importLayout} />
      </>}
      <label>3D walls <select value={wallMode} onChange={(event) => useViewer.getState().setWallMode(event.target.value)}>
        <option value="up">Full height</option>
        <option value="cutaway">Cutaway</option>
        <option value="translucent">Translucent</option>
        <option value="down">Low</option>
      </select></label>
      <button disabled={loading || saveStatus === 'saving'} onClick={saveNow}>
        {saveStatus === 'error' ? 'Retry save' : 'Save layout'}
      </button>
      <span role="status">{saveStatus === 'saved' && !hasSaved ? 'Ready to save' : saveLabels[saveStatus]}</span>
      <div className="connection">
        <span>Live updates · {devices.link}</span>
        <button onClick={() => devices.setPaused(!devices.paused)}>
          {devices.paused ? 'Reconnect live updates' : 'Pause live updates'}
        </button>
      </div>
    </header>
    <section className="device-list" aria-label="Device list">
      <strong>Devices</strong>
      {placedDevices.length ? <ul>{placedDevices.map(([item, id, device]) => {
        const status = confirmedStatus(device.states, id === acDeviceId)
        return <li key={id}>
          <button onClick={(event) => selectPlacedItem(item.id, event)}>{item.name} · {id}</button>
          <b>{status.summary}</b>
          {status.updatedAt && <time dateTime={status.updatedAt}>{status.updatedAt}</time>}
        </li>
      })}</ul> : <span>No linked devices</span>}
      {importError && <span role="alert">{importError}</span>}
    </section>
    <div className="pascal-stage" data-place-lamp-on-plan={armedAsset?.id === floorLamp.id || undefined}
      data-place-wall-ac={wallPlacement ? true : undefined}
      onPointerDownCapture={placeOnWall} onDragOver={acceptFurnitureDrop} onDrop={acceptFurnitureDrop}>
      <LayoutToolsContext.Provider value={{ loading, hasPlan, placedTemplates, armedAsset, placementStatus, panel, setPanel, drawWalls, startPlacement, cancelPlacement, placeAt }}>
        <Editor
          projectId={layoutId}
          layoutVersion="v2"
          actionMenuPlacement="top"
          sidebarTabs={sidebarTabs}
          columnTabId="smart-home-layout"
          onLoad={load}
          onSave={save}
          onSaveStatusChange={setSaveStatus}
          onLoaderChange={setLoading}
          inspectorFooter={selectedDevice && <DeviceControls item={selectedDevice[0]} id={selectedDevice[1]}
            device={selectedDevice[2]} climate={selectedDevice[1] === acDeviceId} />}
          floorplanSceneSlot={<>
            {boundItem && <DevicePlan item={boundItem} point={[boundItem.position[0], boundItem.position[2]]} states={lamp.states} />}
            {boundAc && acWall?.type === 'wall' && <DevicePlan item={boundAc} point={mountedPlanPosition(boundAc, acWall)}
              states={ac.states} climate />}
          </>}
          viewerSceneSlot={<>
            {hasRoom && <>
              {/* Fill the cutaway from its open side while Pascal supplies daylight shadows. */}
              <hemisphereLight args={['#fff3df', '#c7ad8e', 1.75]} />
              <directionalLight position={[3, 6, 4]} color="#fff5e6" intensity={1.1} />
            </>}
            {placedDevices.map(([item, id, device]) => <DeviceScene key={item.id} item={item}
              states={device.states} climate={id === acDeviceId} snapshot={devices.snapshot} />)}
          </>}
        />
      </LayoutToolsContext.Provider>
      {!loading && hasPlan && !hasGeometry && !drawing && !placingItem && !wallPlacement && (
        <button className="empty-draw" onClick={() => drawWalls('walls')}>Draw wall</button>
      )}
    </div>
  </main>
}
