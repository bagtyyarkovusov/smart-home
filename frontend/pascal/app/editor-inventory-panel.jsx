import { useScene } from '@pascal-app/core'
import { useViewer } from '@pascal-app/viewer'
import { useState } from 'react'
import { rooms as originalRooms } from './dashboard/model.mjs'
import { isVilla, storeys } from './dashboard/villa.mjs'
const villaRooms = [...new Map(storeys.flat().map(r=>[r.id,r])).values()]
import { selectPlacedItem } from './device-views'
import { inventoryRows } from './editor-inventory.mjs'
import { furnitureCategory } from './furniture-labels.mjs'
import { localizedName, savedLanguage } from './language.mjs'
import { workspacePhrase as phrase, workspaceText as t } from './workspace-copy.mjs'

function RoomOptions({ language }) {
  const rooms = useScene(s=>isVilla(s.nodes)) ? villaRooms : originalRooms
  return rooms.map((room) => <option key={room.id} value={room.id}>{localizedName(room, language)}</option>)
}

function ItemForm({ row, language }) {
  const { item, name, x, z } = row
  const wallMounted = item.asset.attachTo === 'wall-side'
  function apply(event) {
    event.preventDefault()
    const fields = event.currentTarget.elements
    const nextName = fields.itemName.value.trim()
    if (!nextName) return
    const patch = { name: nextName === name ? item.name : nextName, metadata: { ...item.metadata, roomId: fields.room.value } }
    if (!wallMounted) {
      const nextX = fields.x.valueAsNumber
      const nextZ = fields.z.valueAsNumber
      const changed = nextX !== +(x * 100).toFixed(5) || nextZ !== +(z * 100).toFixed(5)
      if (changed) patch.position = [nextX / 100, item.position[1], nextZ / 100]
    }
    useScene.getState().updateNode(item.id, patch)
  }
  function remove() {
    if (!window.confirm(phrase(`从户型中移除「${name}」？`, `Remove ${name} from the floor plan?`))) return
    useViewer.getState().setSelection({ selectedIds: [] })
    useScene.getState().deleteNode(item.id)
  }
  return <form className="inventory-form" onSubmit={apply}>
    <label>{phrase('名称', 'Name')}
      <input name="itemName" defaultValue={name} required pattern=".*\S.*" maxLength={80} />
    </label>
    <label>{phrase('房间', 'Room')}
      <select name="room" disabled={Boolean(row.configuredRoom)} defaultValue={row.configuredRoom || item.metadata?.roomId || ''}>
        <option value="">{phrase('根据位置自动匹配', 'Auto by position')}</option>
        <RoomOptions language={language} />
      </select>
    </label>
    {row.configuredRoom && <small>{phrase('设备的自动化房间由配置指定。','Automation room is set by device configuration.')}</small>}
    {wallMounted ? <small>{phrase('请在属性面板中调整壁挂位置。', 'Use the inspector to adjust the wall mount.')}</small> :
      <div className="catalog-filters">
        <label>{t('X（厘米）')}<input name="x" type="number" step="any" defaultValue={+(x * 100).toFixed(5)} required /></label>
        <label>{t('Z（厘米）')}<input name="z" type="number" step="any" defaultValue={+(z * 100).toFixed(5)} required /></label>
      </div>}
    <div className="drawing-actions">
      <button type="submit">{phrase('应用更改', 'Apply changes')}</button>
      <button type="button" className="remove" onClick={remove}>{phrase('移除', 'Remove')}</button>
    </div>
  </form>
}

export function Inventory({ openCatalog }) {
  const [search, setSearch] = useState('')
  const [room, setRoom] = useState('')
  const [category, setCategory] = useState('')
  const language = savedLanguage()
  const nodes = useScene((scene) => scene.nodes)
  const selected = useViewer((viewer) => viewer.selection.selectedIds[0])
  const rooms = isVilla(nodes) ? villaRooms : originalRooms
  const rows = inventoryRows(nodes, language, { search, room, category })
  const categories = [...new Set(Object.values(nodes).filter((node) => node.type === 'item').map((node) => node.asset.category))]
  return <>
    <label>{phrase('搜索已放置的物品', 'Search placed items')}
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
    </label>
    <div className="catalog-filters">
      <label>{phrase('房间', 'Room')}
        <select value={room} onChange={(e) => setRoom(e.target.value)}>
          <option value="">{phrase('全部房间', 'All rooms')}</option>
          <RoomOptions language={language} />
        </select>
      </label>
      <label>{t('类别')}
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{t('全部类别')}</option>
          {categories.map((name) => <option key={name} value={name}>{furnitureCategory(name, language)}</option>)}
        </select>
      </label>
    </div>
    <div className="inventory-heading">
      <span role="status">{phrase(`共 ${rows.length} 件`, `${rows.length} items`)}</span>
      <button type="button" onClick={openCatalog}>{phrase('＋ 添加家具', '+ Add furniture')}</button>
    </div>
    <div className="inventory-items">
      {!rows.length && <p>{categories.length ? t('没有符合条件的家具') : phrase('先在目录中添加家具。', 'Add an item from the catalog.')}</p>}
      {rows.map((row) => {
        const { item, name, x, z } = row
        const area = rooms.find((r) => r.id === row.room)
        const active = selected === item.id
        return <div key={item.id}>
          <button type="button" aria-expanded={active} onClick={() => {
            if (isVilla(nodes)) useViewer.getState().setSelection({levelId:row.floorId, buildingId:'building_demo'})
            selectPlacedItem(item.id)
          }}>
            <strong>{name}</strong>
            <small>{area ? localizedName(area, language) : furnitureCategory(item.asset.category, language)} · {Math.round(x * 100)}, {Math.round(z * 100)} cm</small>
          </button>
          {active && <ItemForm key={[item.name, x, z, item.metadata?.roomId].join('/')} row={row} language={language} />}
        </div>
      })}
    </div>
  </>
}
