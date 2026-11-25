import { sceneRegistry, useLiveNodeOverrides } from '@pascal-app/core'
import { useEditor } from '@pascal-app/editor'
import { useViewer } from '@pascal-app/viewer'
import { Html } from '@react-three/drei'
import { createPortal, useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const commandLabels = {
  pending: 'Command pending',
  succeeded: 'Command confirmed',
  timed_out: 'Command timed out',
  rejected: 'Command rejected',
}
const modeLabel = (value) => value[0].toUpperCase() + value.slice(1)

export function selectPlacedItem(id, event) {
  event?.stopPropagation()
  useEditor.getState().setMode('select')
  useViewer.getState().setSelection({ zoneId: null, selectedIds: [id] })
}

export function confirmedStatus(states, climate) {
  const power = states?.power
  const on = power?.value === true
  const label = power ? (on ? 'On' : 'Off') : 'Unknown'
  const mode = states?.mode
  const target = states?.targetTemperature
  const latest = Object.values(states ?? {}).reduce(
    (latest, report) => !latest || report.revision > latest.revision ? report : latest, null,
  )
  return {
    on, label,
    summary: climate && mode && target ? [label, modeLabel(mode.value), target.value + ' °C'].join(' · ') : label,
    updatedAt: latest?.updatedAt,
    description: latest ? 'Confirmed at ' + latest.updatedAt : 'Waiting for confirmed state',
  }
}

export function DeviceControls({ item, id, device, climate }) {
  const { states, capabilities, command, error, request, checkCommandStatus } = device
  const status = confirmedStatus(states, climate)
  const disabled = !states?.power || command?.status === 'pending'
  const target = capabilities?.targetTemperature
  const title = climate ? 'Smart Home climate' : 'Smart Home power'
  return <section className="power-panel" aria-label={title}>
    <strong>{title}</strong>
    <p>{item.name} · {id}</p>
    <p role="status">Confirmed {climate ? 'settings' : 'power'} · <b>{status.summary}</b></p>
    {status.updatedAt && <time dateTime={status.updatedAt}>{status.updatedAt}</time>}
    <div className="power-actions" role="group" aria-label="Power">
      {[true, false].map((value) => <button key={String(value)} onClick={() => request('power', value)}
        aria-pressed={states?.power?.value === value} disabled={disabled}>{value ? 'On' : 'Off'}</button>)}
    </div>
    {climate && target && capabilities.mode && <div className="climate-settings">
      <label><span>Mode</span>
        <select aria-label="Mode" title={states?.mode?.updatedAt} value={states?.mode?.value ?? ''} disabled={disabled}
          onChange={(event) => request('mode', event.target.value)}>
          {capabilities.mode.choices.map((mode) => <option key={mode} value={mode}>{modeLabel(mode)}</option>)}
        </select>
      </label>
      <label><span>Target temperature</span>
        <select aria-label="Target temperature" title={states?.targetTemperature?.updatedAt} value={states?.targetTemperature?.value ?? ''} disabled={disabled}
          onChange={(event) => request('targetTemperature', Number(event.target.value))}>
          {Array.from({ length: target.maximum - target.minimum + 1 }, (_, index) => target.minimum + index)
            .map((value) => <option key={value} value={value}>{value} {target.unit}</option>)}
        </select>
      </label>
    </div>}
    {command && <p role="status">{commandLabels[command.status] ?? command.status}</p>}
    {error && <p role="alert">{error}</p>}
    {command?.status === 'pending' && (command.deviceId || error) && (
      <button onClick={checkCommandStatus}>Check command status</button>
    )}
  </section>
}

function useSelecting() {
  return useEditor((editor) => editor.mode === 'select' || editor.mode === 'edit')
}

export function DevicePlan({ item, point, states, climate }) {
  const badge = useRef(null)
  const selecting = useSelecting()
  useLayoutEffect(() => {
    const node = badge.current
    if (!node) return
    const svg = node.ownerSVGElement
    const width = climate ? 119 : 44
    function update() {
      const matrix = node.parentElement.getScreenCTM()
      if (!matrix) return
      const { a, b, c, d } = matrix
      const determinant = a * d - b * c
      if (!determinant) return
      const linearInverse = new DOMMatrix([d / determinant, -b / determinant, -c / determinant, a / determinant, 0, 0])
      const right = svg.getBoundingClientRect().right
      const offset = matrix.e + 14 + width <= right ? 14 : -(width + 14)
      const { a: x, b: y, c: z, d: w, e, f } = linearInverse.translate(offset, 12)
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
  const width = climate ? 119 : 44
  const name = climate ? 'wall AC' : 'floor lamp'
  return <g transform={'translate(' + x + ' ' + z + ')'} aria-label={'2D ' + (climate ? 'AC' : 'lamp') + ' power ' + status.label}>
    {!climate && <circle r={0.29} fill="none" stroke={status.on ? '#c47a15' : '#2457b8'} strokeWidth={0.025} pointerEvents="none" />}
    <g ref={badge}>
      <g className="plan-power" role="button" tabIndex={selecting ? 0 : -1}
        aria-label={'Select ' + name + ' in 2D · ' + status.summary} aria-description={status.description}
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
    if (!climate || !rendered || !knownPower) return
    const previous = motion.current
    // Pascal clones each GLB. Only this placed item's hinge receives the confirmed pose.
    const blade = previous.blade?.parent && rendered === anchor
      ? previous.blade : rendered.getObjectByName('AC_Louver')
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
  const name = climate ? 'wall AC' : 'floor lamp'
  return createPortal(<>
    {!climate && status.on && <pointLight position={[0, height * 0.88, 0]} color="#ffc28a" intensity={32} distance={3.2} />}
    <Html position={climate ? [0, 0.43, 0.11] : [0, height + 0.28, 0]} center
      style={{ pointerEvents: selecting ? 'auto' : 'none' }}>
      <button className="scene-power" data-on={status.on} data-climate={climate || undefined} disabled={!selecting}
        onClick={(event) => selectPlacedItem(item.id, event)}
        aria-label={'Select ' + name + ' in 3D · ' + status.summary} title={status.description}
        aria-description={status.description}>{status.summary}</button>
    </Html>
  </>, anchor)
}
