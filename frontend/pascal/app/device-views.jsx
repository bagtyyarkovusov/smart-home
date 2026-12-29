import { sceneRegistry, useLiveNodeOverrides } from '@pascal-app/core'
import { useEditor } from '@pascal-app/editor'
import { useViewer } from '@pascal-app/viewer'
import { Html } from '@react-three/drei'
import { createPortal, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { workspaceText as t, workspacePhrase as phrase } from './workspace-copy.mjs'
import { furnitureName } from './furniture-labels.mjs'
import { savedLanguage } from './language.mjs'

const commandLabels = {
  pending: '命令处理中',
  succeeded: '命令已确认',
  timed_out: '命令超时',
  rejected: '命令被拒绝',
}
const modes = { cool: '制冷', dry: '除湿', fan: '送风', heat: '制热' }
const modeLabel = (value) => phrase(modes[value] || value, value[0].toUpperCase() + value.slice(1))

export function selectPlacedItem(id, event) {
  event?.stopPropagation()
  useEditor.getState().setMode('select')
  useViewer.getState().setSelection({ zoneId: null, selectedIds: [id] })
}

export function confirmedStatus(states, climate) {
  const power = states?.power
  const on = power?.value === true
  const label = t(power ? (on ? '开启' : '关闭') : '待确认')
  const mode = states?.mode
  const target = states?.targetTemperature
  const latest = Object.values(states ?? {}).reduce(
    (latest, report) => !latest || report.revision > latest.revision ? report : latest, null,
  )
  return {
    on, label,
    summary: states?.opening ? states.opening.value + '%' : climate && mode && target
      ? [label, modeLabel(mode.value), target.value + ' °C'].join(' · ')
      : states?.brightness ? label + ' · ' + states.brightness.value + '%' : label,
    updatedAt: latest?.updatedAt,
    description: latest ? t('确认于') + ' ' + latest.updatedAt : t('等待确认状态'),
  }
}

export function DeviceControls({ item, id, device, climate }) {
  const { states, capabilities, command, error, request, checkCommandStatus } = device
  const status = confirmedStatus(states, climate)
  const curtain = item.asset.id === 'wall-curtain'
  const disabled = !(states?.power || states?.opening) || command?.status === 'pending'
  const target = capabilities?.targetTemperature
  const title = curtain ? phrase('窗帘开度','Curtain opening') : climate ? phrase('智慧家居温控', 'Smart Home climate') : t('智慧家居电源控制')
  return <section className="power-panel" aria-label={title}>
    <strong>{title}</strong>
    <p>{item.name !== item.asset.name ? item.name : furnitureName(item.asset, savedLanguage())} · {id}</p>
    <p role="status">{climate || curtain ? phrase('已确认设置', 'Confirmed settings') : t('已确认电源状态')} · <b>{status.summary}</b></p>
    {status.updatedAt && <time dateTime={status.updatedAt}>{status.updatedAt}</time>}
    {curtain ? <label>{title}
      <select disabled={disabled} value={states?.opening?.value ?? ''} onChange={e=>request('opening',+e.target.value)}>
        {Array.from({length:101},(_,v)=><option key={v} value={v}>{v}%</option>)}
      </select>
    </label> : <div className="power-actions" role="group" aria-label={phrase('电源', 'Power')}>
      {[true, false].map((value) => <button key={String(value)} onClick={() => request('power', value)}
        aria-pressed={states?.power?.value === value} disabled={disabled}>{t(value ? '开启' : '关闭')}</button>)}
    </div>}
    {capabilities?.brightness && <label>{phrase('亮度', 'Brightness')}
      <select value={states?.brightness?.value ?? ''} disabled={disabled}
        onChange={(event) => request('brightness', Number(event.target.value))}>
        {[...new Set([1, 10, 25, 50, 75, 100, states?.brightness?.value])].filter(Number.isFinite)
          .sort((a, b) => a - b).map((v) => <option key={v} value={v}>{v}%</option>)}
      </select>
    </label>}
    {climate && target && capabilities.mode && <div className="climate-settings">
      <label><span>{phrase('模式', 'Mode')}</span>
        <select title={states?.mode?.updatedAt} value={states?.mode?.value ?? ''} disabled={disabled}
          onChange={(event) => request('mode', event.target.value)}>
          {capabilities.mode.choices.map((mode) => <option key={mode} value={mode}>{modeLabel(mode)}</option>)}
        </select>
      </label>
      <label><span>{phrase('目标温度', 'Target temperature')}</span>
        <select title={states?.targetTemperature?.updatedAt} value={states?.targetTemperature?.value ?? ''} disabled={disabled}
          onChange={(event) => request('targetTemperature', Number(event.target.value))}>
          {Array.from({ length: target.maximum - target.minimum + 1 }, (_, index) => target.minimum + index)
            .map((value) => <option key={value} value={value}>{value} {target.unit}</option>)}
        </select>
      </label>
    </div>}
    {command && <p role="status">{t(commandLabels[command.status] ?? command.status)}</p>}
    {error && <p role="alert">{error}</p>}
    {command?.status === 'pending' && (command.deviceId || error) && (
      <button onClick={checkCommandStatus}>{t('查询命令状态')}</button>
    )}
  </section>
}

function useSelecting() {
  return useEditor((editor) => !editor.isPreviewMode && (editor.mode === 'select' || editor.mode === 'edit'))
}

export function DevicePlan({ item, point, states, climate }) {
  const badge = useRef(null)
  const selecting = useSelecting()
  useLayoutEffect(() => {
    const node = badge.current
    if (!node) return
    const svg = node.ownerSVGElement
    const width = climate ? 140 : 94
    function update() {
      const matrix = node.parentElement.getScreenCTM()
      if (!matrix) return
      const { a, b, c, d } = matrix
      const determinant = a * d - b * c
      if (!determinant) return
      const linearInverse = new DOMMatrix([d / determinant, -b / determinant, -c / determinant, a / determinant, 0, 0])
      const right = svg.getBoundingClientRect().right
      // Keep status outside Pascal's central room labels.
      const left = svg.getBoundingClientRect().left
      const offset = matrix.e - left > width + 18 ? -(width + 14) : Math.min(14,right-matrix.e-width)
      const { a: x, b: y, c: z, d: w, e, f } = linearInverse.translate(offset, climate ? 16 : -24)
      node.setAttribute('transform', 'matrix(' + [x, y, z, w, e, f].join(' ') + ')')
    }
    const changes = new MutationObserver(update)
    for (let element = node.parentElement; element; element = element.parentElement) {
      changes.observe(element, { attributes: true, attributeFilter: ['transform', 'viewBox'] })
      if (element === svg) break
    }
    const resize = new ResizeObserver(update)
    resize.observe(svg)
    update()
    return () => { resize.disconnect(); changes.disconnect() }
  }, [climate])
  const [x, z] = point
  const status = confirmedStatus(states, climate)
  const width = climate ? 140 : 94
  const name = item.asset.id === 'wall-curtain' ? phrase('智能窗帘','smart curtain') : climate ? phrase('壁挂空调', 'wall AC') : phrase('落地灯', 'floor lamp')
  return <g transform={'translate(' + x + ' ' + z + ')'} aria-label={'2D ' + name + ' · ' + status.summary}>
    {!climate && <circle r={0.29} fill="none" stroke={status.on ? '#c47a15' : '#2457b8'} strokeWidth={0.025} pointerEvents="none" />}
    <g ref={badge}>
      <g className="plan-power" role="button" tabIndex={selecting ? 0 : -1}
        aria-label={phrase('在 2D 图中选择' + name, 'Select ' + name + ' in 2D') + ' · ' + status.summary} aria-description={status.description}
        pointerEvents={selecting ? 'auto' : 'none'}
        onClick={(event) => selectPlacedItem(item.id, event)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            selectPlacedItem(item.id, event)
          }
        }}>
        <title>{status.description}</title>
        <rect width={width} height={21} rx={4} fill={status.on ? (climate ? '#e5f0ff' : '#ffe7a1') : '#fff'} stroke="#2457b8" />
        <text x={width / 2} y={14} textAnchor="middle" fontSize={12} fill="#172a3a">{status.summary}</text>
      </g>
    </g>
  </g>
}

export function DeviceScene({ item, states, climate, snapshot }) {
  const [anchor, setAnchor] = useState(null)
  const motion = useRef({ blade: null, snapshot: -1 })
  const motionPreference = useRef(null)
  const selecting = useSelecting()
  const liveScale = useLiveNodeOverrides((overrides) => overrides.get(item.id)?.scale)
  const status = confirmedStatus(states, climate)
  const knownPower = Boolean(states?.power)
  useEffect(() => {
    motionPreference.current = window.matchMedia('(prefers-reduced-motion: reduce)')
  }, [])

  useFrame((_frame, delta) => {
    const rendered = sceneRegistry.nodes.get(item.id) ?? null
    if (rendered !== anchor) setAnchor(rendered)
    if (states?.opening && rendered) {
      const fraction = 1 - .88 * states.opening.value / 100
      for (let i=0;i<32;i++) {
        const pleat = rendered.getObjectByName('Pleat_'+i)
        if (!pleat) break
        pleat.scale.x = fraction
        const edge = i < 16 ? -.8 : .8
        pleat.position.x = edge + (-.775 + .05*i - edge)*fraction
      }
    }
    if (!climate || !rendered || !knownPower) return
    const previous = motion.current
    // Pascal clones each GLB. Only this placed item's hinge receives the confirmed pose.
    const blade = rendered.getObjectByName('AC_Louver')
    if (!blade) return
    const target = status.on ? -Math.PI / 2 : 0
    if (previous.blade !== blade || previous.snapshot !== snapshot || motionPreference.current?.matches) {
      blade.rotation.x = target
      motion.current = { blade, snapshot }
    } else if (blade.rotation.x !== target) {
      const next = target + (blade.rotation.x - target) * Math.exp(-11 * delta)
      blade.rotation.x = Math.abs(next - target) < 0.004 ? target : next
    }
  })
  if (!anchor) return null
  const height = item.asset.dimensions[1] * (liveScale ?? item.scale)[1]
  const name = item.asset.id === 'wall-curtain' ? phrase('智能窗帘','smart curtain') : climate ? phrase('壁挂空调', 'wall AC') : phrase('落地灯', 'floor lamp')
  return createPortal(<>
    {!climate && status.on && <pointLight position={[0, height * 0.88, 0]} color="#ffc28a" intensity={32 * (states?.brightness?.value ?? 100) / 100} distance={3.2} />}
    <Html position={climate ? [0, 0.43, 0.11] : [0, height + 0.28, 0]} center
      style={{ pointerEvents: selecting ? 'auto' : 'none' }}>
      <button className="scene-power" data-on={status.on} data-climate={climate || undefined} disabled={!selecting}
        onClick={(event) => selectPlacedItem(item.id, event)}
        aria-label={phrase('在 3D 图中选择' + name, 'Select ' + name + ' in 3D') + ' · ' + status.summary} title={status.description}
        aria-description={status.description}>{status.summary}</button>
    </Html>
  </>, anchor)
}
