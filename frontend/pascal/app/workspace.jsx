import { ItemNode, loadPlugin, setLocale, useLiveNodeOverrides, useScene } from '@pascal-app/core'
import { activateCatalogItem, applySceneGraphToEditor, cancelActiveTool, Editor, getSavedSceneDocument, isTypingTarget, isViewVisible, openEditorView, selectWallDrawVariant, useEditor, selectDefaultBuildingAndLevel, useSelection } from '@pascal-app/editor'
import { registerBundledLocales } from '@pascal-app/editor/locales'
import { HavenBrand, HavenLanguage } from './haven-brand'
import { languageKey, savedLanguage, setDocumentLanguage } from './language.mjs'
import { workspaceText as t, workspacePhrase as phrase } from './workspace-copy.mjs'
import { furnitureName as catalogName, furnitureCategory as catalogCategory } from './furniture-labels.mjs'
import { builtinPlugin } from '@pascal-app/nodes'
import { configureViewer, setSlotDefaultOverrides, useViewer } from '@pascal-app/viewer'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { confirmedStatus, DeviceControls, DevicePlan, DeviceScene, selectPlacedItem } from './device-views'
import { filterFurniture, floorLamp, furnitureById, furnitureCategories } from './furniture-catalog.mjs'
import { acDeviceId, curtainId, deviceForTemplate, deviceId, findBoundItem, findWallMount, layoutDocument, layoutId, mountedPlanPosition, proceduralFloorLamp, startingScene } from './scene.mjs'
import { Inventory } from './editor-inventory-panel'
import { readLayout } from './editor-inventory.mjs'
import { upgradeBalconyAccess } from './dashboard/villa.mjs'
import { apiFetch } from './client.mjs'
import { api, useDevices } from './use-devices'
import { useAccount } from './session'

const endpoint = `${api}/api/layouts/${layoutId}/pascal`
const furnitureDragType = 'application/x-smart-home-furniture'
const LayoutToolsContext = createContext(null)
const furnitureName = (asset) => catalogName(asset, savedLanguage())
const furnitureCategory = (name) => catalogCategory(name, savedLanguage())
const sidebarTabs = () => [{ id: 'smart-home-layout', label: t('户型工具'), component: LayoutTools }]
const saveLabels = {
  idle: '就绪', pending: '有未保存的更改', saving: '正在保存…',
  saved: '已保存', paused: '保存已暂停', error: '保存失败，草稿仍可编辑。',
}

let plugin
export default function Workspace() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    registerBundledLocales()
    const language = savedLanguage()
    setDocumentLanguage(language)
    setLocale(language === 'en' ? 'en' : 'zh-CN')
    configureViewer({ assetsBaseUrl: window.location.origin, iconsBaseUrl: '/icons' })
    if (useViewer.getState().sceneTheme === 'studio') useViewer.getState().setSceneTheme('night')
    // Unpainted demo rooms use solid finishes so they render without texture downloads.
    setSlotDefaultOverrides({ 'library:concrete-drywall': '#efe7da', 'library:wood-woodplank48': '#ae896d' })
    plugin ??= loadPlugin(builtinPlugin)
    plugin.then(() => setReady(true), (failure) => setError(String(failure)))
  }, [])
  if (!ready) return <p>{error || t('正在加载户型编辑器…')}</p>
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

  return <section className="furniture-tools" aria-label={t('户型工具')} onKeyDownCapture={(event) => {
    // Keep native Space activation ahead of Pascal's canvas-pan shortcut.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) event.stopPropagation()
    if (event.key === 'Escape' && armedAsset) {
      event.preventDefault()
      event.stopPropagation()
      cancelPlacement()
    }
  }}>
    <div className="layout-tool-switch" role="group" aria-label={t('户型工具面板')}>
      {['Draw', 'Catalog', 'Inventory'].map((name) => <button key={name} type="button" aria-pressed={panel === name}
        onClick={() => {
          if (name !== 'Catalog') cancelPlacement()
          if (name !== 'Draw') cancelDrawing()
          setPanel(name)
        }}>{name === 'Draw' ? t('绘制') : name === 'Catalog' ? t('家具目录') : phrase('清单', 'Inventory')}</button>)}
    </div>
    {panel === 'Inventory' ? <Inventory openCatalog={() => setPanel('Catalog')} /> : panel === 'Draw' ? <div className="drawing-actions">
      <button type="button" disabled={loading} onClick={() => drawWalls('walls')}>{t('绘制墙体')}</button>
      <button type="button" disabled={loading} onClick={() => drawWalls('rectangle')}>{t('绘制房间')}</button>
    </div> : <>
      <div className="catalog-filters">
        <label>{t('搜索家具')}
          <input ref={searchInput} type="search" value={search}
            onChange={(event) => changeFilters(event.target.value, category)} />
        </label>
        <label>{t('类别')}
          <select value={category} onChange={(event) => changeFilters(search, event.target.value)}>
            <option value="">{t('全部类别')}</option>
            {furnitureCategories.map((name) => <option key={name} value={name}>{furnitureCategory(name)}</option>)}
          </select>
        </label>
      </div>
      <p className="catalog-count" role="status">
        {results.length ? phrase(`共 ${results.length} 件家具`, `${results.length} catalog items`) : t('没有符合条件的家具')}
      </p>
      <div className="catalog-results">
        {results.length ? <div className="furniture-templates">
          {results.map((asset) => {
            const unavailable = placedTemplates.includes(asset.id)
            return <button key={asset.id} type="button" aria-label={furnitureName(asset)} aria-pressed={template === asset}
              disabled={loading || Boolean(unavailable)} draggable={!loading && !unavailable}
              aria-description={unavailable ? t('已在户型中') : asset.attachTo ? phrase('壁挂安装', 'Mounts on a wall') : undefined}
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
              <span>{furnitureName(asset)}</span>
              {unavailable && <small>{t('已在户型中')}</small>}
            </button>
          })}
        </div> : <button type="button" onClick={() => {
          changeFilters('', '')
          searchInput.current.focus()
        }}>{t('清除筛选')}</button>}
      </div>
      <p className="catalog-placement-status" role="status">
        {placementStatus || (armedAsset?.attachTo
          ? phrase('点击墙面安装设备，按 Esc 取消。', 'Click the wall face to mount the device. Esc to cancel.')
          : armedAsset
            ? phrase(`点击户型图放置「${furnitureName(armedAsset)}」，按 Esc 取消。`, `Click the plan to place ${furnitureName(armedAsset)}. Press Esc to cancel.`)
            : t('选择家具后点击户型图，也可以将家具拖到图中。'))}
      </p>
      {!hasPlan && <button type="button" onClick={() => openEditorView('2d')}>{t('打开 2D 户型图')}</button>}
      <form className="catalog-coordinates" onSubmit={(event) => {
        event.preventDefault()
        const fields = event.currentTarget.elements
        if (template) placeAt(template, fields.x.valueAsNumber / 100, fields.z.valueAsNumber / 100)
      }}>
        <p>{template?.attachTo ? phrase('请在墙面附近选择一点。', 'Enter a point near the chosen wall face.') : template ? `${t('坐标放置')} · ${furnitureName(template)}` : t('选择家具后可按坐标放置。')}</p>
        <label>{t('X（厘米）')}<input ref={coordinates} name="x" type="number" step="any" defaultValue="0" required /></label>
        <label>{t('Z（厘米）')}<input name="z" type="number" step="any" defaultValue="0" required /></label>
        <button disabled={loading || !template}>{t('按坐标放置')}</button>
      </form>
    </>}
  </section>
}

function DemoEditor() {
  const [language, setLanguage] = useState(savedLanguage)
  function changeLanguage(next) {
    localStorage.setItem(languageKey, next)
    setDocumentLanguage(next)
    setLocale(next === 'en' ? 'en' : 'zh-CN')
    setLanguage(next)
  }
  const villa = useScene(scene=>Boolean(scene.nodes.level_upper && scene.nodes.level_demo?.metadata?.havenVersion===3))
  const floor = useViewer(viewer=>viewer.selection.levelId)
  const wallMode = useViewer((viewer) => viewer.wallMode)
  const {authenticated} = useAccount()
  const devices = useDevices(authenticated)
  const lamp = devices.device(deviceId)
  const ac = devices.device(acDeviceId)
  const curtain = devices.device(curtainId)
  // Keep deleted bindings in memory so Pascal's undo can restore the same ID.
  const [bindings, setBindings] = useState({})
  const bindingRef = useRef({})
  // Undefined means loading failed. Only a real 404 permits create-only writes.
  const revision = useRef(undefined)
  const loadSequence = useRef(0)
  const [conflict, setConflict] = useState(false)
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
  const boundCurtain = useScene(scene=>findBoundItem(scene.nodes,bindings,curtainId))
  const curtainWall = useScene(scene=>boundCurtain && scene.nodes[boundCurtain.parentId])
  const acWall = useScene((scene) => boundAc && scene.nodes[boundAc.parentId])
  const placedDevices = [[boundItem, deviceId, lamp], [boundAc, acDeviceId, ac], [boundCurtain, curtainId, curtain]].filter(([item]) => item)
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

  // Pascal may restore site mode on a furnished plan, leaving the 2D view empty.
  // Selecting the level also triggers the editor's fit-to-level viewport.
  const focused = useRef(false)
  useEffect(() => {
    if (loading || focused.current) return
    const frame = requestAnimationFrame(() => {
      const levels = Object.values(useScene.getState().nodes).filter((node) => node.type === 'level')
      if (!levels.length) return
      useEditor.getState().setPhase('building')
      selectDefaultBuildingAndLevel()
      focused.current = true
    })
    return () => cancelAnimationFrame(frame)
  }, [loading])

  function updateBindings(next) {
    bindingRef.current = next
    setBindings(next)
  }

  useEffect(() => {
    function handleWorkspaceKeys(event) {
      if (event.key === 'Escape' && wallPlacement) {
        setWallPlacement(null)
        setPlacementStatus(t('已取消放置。'))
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
      useEditor.getState().setActiveSidebarPanel(sidebarTabs()[0].id)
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

  function downloadLayout() {
    const doc = layoutDocument(getSavedSceneDocument(), bindingRef.current)
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'haven-layout.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function importLayout(event) {
    const [file] = event.target.files
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 5_000_000) throw new Error('File too large')
      const { scene, bindings: importedBindings } = readLayout(await file.text())
      if (hasGeometry && !window.confirm(phrase(
        '导入会替换当前户型及家具并自动保存。确定继续？',
        'Import replaces the current floor plan and inventory, then autosaves. Continue?',
      ))) return
      cancelPlacement()
      cancelDrawing()
      applySceneGraphToEditor(scene)
      updateBindings(importedBindings)
      useEditor.getState().setPhase('building')
      selectDefaultBuildingAndLevel()
      openEditorView('2d')
      setSaveStatus('pending')
      setImportError('')
    } catch {
      setImportError(t('导入失败，请选择有效的户型 JSON 文件。'))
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
      setPlacementStatus(t('已取消放置。'))
    }
    if (!placement.current) return
    const { asset } = placement.current
    placement.current = null
    const editor = useEditor.getState()
    if (editor.mode === 'build' && editor.tool === 'item' && editor.selectedItem?.id === asset.id) {
      cancelActiveTool()
    }
    clearCatalogItem(asset)
    setPlacementStatus(t('已取消放置。'))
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
      setPlacementStatus(phrase('请靠近一面足够宽的直墙。', 'Choose a point near a straight wall wide enough for this device.'))
      return
    }
    cancelPlacement()
    useEditor.getState().setMode('select')
    const item = ItemNode.parse({ asset, name: asset.name, position: [x, 0, z], ...mount })
    scene.createNode(item, mount?.parentId ?? levelId)
    bindItem(item)
    selectPlacedItem(item.id)
    setPlacementStatus(phrase(`已放置「${furnitureName(asset)}」。`, `Placed ${furnitureName(asset)}.`))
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
      setPlacementStatus(phrase(`已放置「${furnitureName(intent.asset)}」。`, `Placed ${furnitureName(intent.asset)}.`))
    } else {
      setPlacementStatus(t('已取消放置。'))
    }
  }, [placingItem, activeItem, hasPlan, boundItem, mode, selectedNode])

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current
    const response = await apiFetch(endpoint, { cache: 'no-store' })
    const document = response.ok ? await response.json() : null
    if (!response.ok && response.status !== 404) {
      throw new Error(`Load HTTP ${response.status}`)
    }
    // A superseded request must never replace the active document's ETag.
    const scene = document ? upgradeBalconyAccess(document.scene) : startingScene()
    if (sequence !== loadSequence.current) return scene
    revision.current = response.ok ? response.headers.get('ETag') ?? undefined : null
    setHasSaved(Boolean(document))
    updateBindings(document?.bindings ?? {})
    openEditorView('2d')
    return scene
  }, [])

  const save = useCallback((scene, options) => {
    const body = JSON.stringify(layoutDocument(scene, bindingRef.current))
    const write = writes.current.catch(() => {}).then(async () => {
      if (revision.current === undefined) throw new Error('Unknown layout revision')
      const guard = revision.current === null ? { 'If-None-Match': '*' } : { 'If-Match': revision.current }
      const response = await apiFetch(endpoint, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', ...guard }, body,
        keepalive: options?.keepalive && body.length < 48_000,
      })
      if ([409, 412].includes(response.status)) {
        revision.current = undefined
        setConflict(true)
      }
      if (!response.ok) throw new Error(`Save HTTP ${response.status}`)
      revision.current = response.headers.get('ETag') ?? undefined
      setConflict(false)
      setHasSaved(true)
    })
    writes.current = write
    return write
  }, [])

  useEffect(() => {
    if (!conflict && saveStatus !== 'error') return
    const protectDraft = (event) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', protectDraft)
    return () => window.removeEventListener('beforeunload', protectDraft)
  }, [conflict, saveStatus])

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
    <header className="haven-header editor-header">
      <div className="editor-heading">
        <HavenBrand language={language} label={t('住宅控制台')} />
        <h1>{t('编辑户型')}</h1>
      </div>
      <div className="editor-header-actions">
        <a className="editor-back" href="/dashboard">← {t('返回控制台')}</a>
        <HavenLanguage language={language} onChange={changeLanguage} />
      </div>
    </header>
    <div className="host-bar">
      <div className="editor-layout-actions">
        <button disabled={loading || conflict} onClick={() => importInput.current.click()}>{t('导入户型')}</button>
        <input ref={importInput} type="file" hidden accept=".json,application/json" onChange={importLayout} />
        <button disabled={loading} onClick={downloadLayout}>{phrase('导出 JSON', 'Export JSON')}</button>
        {villa && <select aria-label={phrase('当前楼层','Editing floor')} value={floor??'level_demo'}
          onChange={event=>{
            cancelPlacement()
            useViewer.getState().setSelection({buildingId:'building_demo',levelId:event.target.value,zoneId:null,selectedIds:[]})
          }}>
          <option value="level_demo">{phrase('一楼','Ground floor')}</option>
          <option value="level_upper">{phrase('二楼','Upper floor')}</option>
        </select>}
        <label>{t('3D 墙体显示')} <select value={wallMode} onChange={(event) => useViewer.getState().setWallMode(event.target.value)}>
          <option value="up">{t('完整墙体')}</option>
          <option value="cutaway">{t('剖切')}</option>
          <option value="translucent">{t('半透明')}</option>
          <option value="down">{t('低墙')}</option>
        </select></label>
      </div>
      <div className="editor-layout-actions editor-save-actions">
        <span className="editor-save-status" data-state={conflict ? 'error' : saveStatus} role="status">
          {conflict ? phrase('其他窗口已保存，请先导出草稿再重新加载。', 'Newer save found. Export your draft before reloading.') : saveStatus === 'saved' && !hasSaved ? t('可保存') : t(saveLabels[saveStatus])}
        </span>
        <button className="editor-save" disabled={loading || conflict || saveStatus === 'saving'} onClick={saveNow}>
          {saveStatus === 'error' ? t('重试保存') : t('保存户型')}
        </button>
      </div>
    </div>
    <section className="device-list" aria-label={t('设备列表')}>
      <strong>{t('设备')}</strong>
      {placedDevices.length ? <ul>{placedDevices.map(([item, id, device]) => {
        const status = confirmedStatus(device.states, id === acDeviceId)
        return <li key={id}>
          <button onClick={(event) => selectPlacedItem(item.id, event)}>{item.name && item.name !== item.asset.name ? item.name : furnitureName(item.asset)} · {id}</button>
          <b>{status.summary}</b>
          {status.updatedAt && <time dateTime={status.updatedAt}>{status.updatedAt}</time>}
        </li>
      })}</ul> : <span>{t('没有已绑定的设备')}</span>}
      {importError && <span role="alert">{importError}</span>}
      <div className="connection">
        <span className="haven-connection" data-connected={devices.link === 'connected'}>
          {{ connecting: t('连接中'), connected: t('已连接'), disconnected: t('已断开'), paused: t('已暂停') }[devices.link]}
        </span>
        <button type="button" onClick={() => devices.setPaused(!devices.paused)}>{devices.paused ? t('重新连接') : t('暂停实时更新')}</button>
      </div>
    </section>
    <div className="pascal-stage" data-place-lamp-on-plan={armedAsset?.id === floorLamp.id || undefined}
      data-place-wall-ac={wallPlacement ? true : undefined}
      onPointerDownCapture={placeOnWall} onDragOver={acceptFurnitureDrop} onDrop={acceptFurnitureDrop}>
      <LayoutToolsContext.Provider value={{ loading, hasPlan, placedTemplates, armedAsset, placementStatus, panel, setPanel, drawWalls, startPlacement, cancelPlacement, placeAt }}>
        <Editor
          projectId={layoutId}
          locale={language === 'en' ? 'en' : 'zh-CN'}
          layoutVersion="v2"
          actionMenuPlacement="top"
          sidebarTabs={sidebarTabs()}
          columnTabId="smart-home-layout"
          onLoad={load}
          onSave={save}
          onSaveStatusChange={setSaveStatus}
          onLoaderChange={setLoading}
          inspectorFooter={selectedDevice && <DeviceControls item={selectedDevice[0]} id={selectedDevice[1]}
            device={selectedDevice[2]} climate={selectedDevice[1] === acDeviceId} />}
          floorplanSceneSlot={<>
            {boundItem && (!villa || boundItem.parentId===floor) && <DevicePlan item={boundItem} point={[boundItem.position[0], boundItem.position[2]]} states={lamp.states} />}
            {boundCurtain && curtainWall?.type === 'wall' && (!villa || curtainWall.parentId===floor) && <DevicePlan item={boundCurtain}
              point={mountedPlanPosition(boundCurtain,curtainWall)} states={curtain.states} />}
            {boundAc && acWall?.type === 'wall' && (!villa || acWall.parentId===floor) && <DevicePlan item={boundAc} point={mountedPlanPosition(boundAc, acWall)}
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
        <button className="empty-draw" onClick={() => drawWalls('walls')}>{t('绘制墙体')}</button>
      )}
    </div>
  </main>
}
