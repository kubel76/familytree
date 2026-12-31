import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import calcTree from 'relatives-tree'
import type { Connector, ExtNode, Node } from 'relatives-tree/lib/types'
import type { Event, Id } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import type { PersonSummary } from './card-summary.ts'
import { toRelativesTreeNodes } from './relatives-adapter.ts'
import type { VisibleFamily } from './select-visible.ts'

const CARD_WIDTH = 190
const CARD_HEIGHT = 88
const CELL_WIDTH = CARD_WIDTH / 2
const CELL_HEIGHT = CARD_HEIGHT / 2
const MIN_SCALE = 0.4
const MAX_SCALE = 2
const ZOOM_STEP = 1.15

interface ViewportState {
  x: number
  y: number
  scale: number
}

interface PointerPoint {
  x: number
  y: number
}

interface DragState {
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
}

interface PinchState {
  distance: number
  scale: number
  worldX: number
  worldY: number
}

interface RelativesTreeViewProps {
  visible: VisibleFamily
  events: readonly Event[]
  focusId: Id
  summaries: ReadonlyMap<Id, PersonSummary>
  onFocusChange: (personId: Id) => void
}

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

function distanceBetween(a: PointerPoint, b: PointerPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function middleOf(a: PointerPoint, b: PointerPoint): PointerPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function connectorNode(connector: Connector, key: number): ReactNode {
  const [x1, y1, x2, y2] = connector
  return (
    <line
      key={key}
      x1={x1 * CELL_WIDTH}
      y1={y1 * CELL_HEIGHT}
      x2={x2 * CELL_WIDTH}
      y2={y2 * CELL_HEIGHT}
      stroke="#94a3b8"
      strokeWidth={2}
      strokeLinecap="round"
    />
  )
}

export function RelativesTreeView({
  visible,
  events,
  focusId,
  summaries,
  onFocusChange,
}: RelativesTreeViewProps) {
  const nodes = useMemo(() => toRelativesTreeNodes(visible, events), [visible, events])
  const layout = useMemo(
    () => calcTree(nodes as unknown as Node[], { rootId: focusId }),
    [nodes, focusId],
  )
  const renderedIds = useMemo(() => new Set(layout.nodes.map((node) => node.id)), [layout])
  const missingNames = useMemo(
    () =>
      visible.persons
        .filter((person) => !renderedIds.has(person.id))
        .map((person) => summaries.get(person.id)?.name ?? person.id)
        .sort((a, b) => a.localeCompare(b, 'uk')),
    [visible.persons, renderedIds, summaries],
  )

  const viewportRef = useRef<HTMLDivElement>(null)
  const pointersRef = useRef(new Map<number, PointerPoint>())
  const dragRef = useRef<DragState | null>(null)
  const pinchRef = useRef<PinchState | null>(null)
  const [view, setView] = useState<ViewportState>({ x: 0, y: 0, scale: 1 })
  const viewRef = useRef(view)

  useEffect(() => {
    viewRef.current = view
  }, [view])

  const focusNode = useMemo(
    () => layout.nodes.find((node) => node.id === focusId),
    [layout, focusId],
  )

  const centerOnFocus = useCallback(
    (scale: number) => {
      const viewport = viewportRef.current
      if (viewport === null || focusNode === undefined) return
      const centerX = focusNode.left * CELL_WIDTH + CARD_WIDTH / 2
      const centerY = focusNode.top * CELL_HEIGHT + CARD_HEIGHT / 2
      setView({
        scale,
        x: viewport.clientWidth / 2 - centerX * scale,
        y: viewport.clientHeight / 2 - centerY * scale,
      })
    },
    [focusNode],
  )

  useEffect(() => {
    centerOnFocus(1)
  }, [centerOnFocus])

  useEffect(() => {
    const viewport = viewportRef.current
    if (viewport === null) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = viewport.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const pointerY = event.clientY - rect.top
      const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP
      setView((current) => {
        const scale = clampScale(current.scale * factor)
        const ratio = scale / current.scale
        return {
          scale,
          x: pointerX - (pointerX - current.x) * ratio,
          y: pointerY - (pointerY - current.y) * ratio,
        }
      })
    }
    viewport.addEventListener('wheel', onWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', onWheel)
  }, [])

  const zoomFromCenter = (factor: number) => {
    const viewport = viewportRef.current
    if (viewport === null) return
    const centerX = viewport.clientWidth / 2
    const centerY = viewport.clientHeight / 2
    setView((current) => {
      const scale = clampScale(current.scale * factor)
      const ratio = scale / current.scale
      return {
        scale,
        x: centerX - (centerX - current.x) * ratio,
        y: centerY - (centerY - current.y) * ratio,
      }
    })
  }

  const startDrag = (pointerId: number, point: PointerPoint) => {
    const current = viewRef.current
    dragRef.current = {
      pointerId,
      startX: point.x,
      startY: point.y,
      originX: current.x,
      originY: current.y,
    }
  }

  const startPinch = () => {
    const viewport = viewportRef.current
    const points = [...pointersRef.current.values()]
    if (viewport === null || points.length < 2) return
    const first = points[0]!
    const second = points[1]!
    const center = middleOf(first, second)
    const rect = viewport.getBoundingClientRect()
    const current = viewRef.current
    pinchRef.current = {
      distance: Math.max(1, distanceBetween(first, second)),
      scale: current.scale,
      worldX: (center.x - rect.left - current.x) / current.scale,
      worldY: (center.y - rect.top - current.y) / current.scale,
    }
    dragRef.current = null
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button') !== null) return
    const viewport = event.currentTarget
    viewport.setPointerCapture(event.pointerId)
    const point = { x: event.clientX, y: event.clientY }
    pointersRef.current.set(event.pointerId, point)
    if (pointersRef.current.size === 1) {
      startDrag(event.pointerId, point)
    } else if (pointersRef.current.size === 2) {
      startPinch()
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current
    if (!pointers.has(event.pointerId)) return
    const point = { x: event.clientX, y: event.clientY }
    pointers.set(event.pointerId, point)
    if (pointers.size >= 2 && pinchRef.current !== null) {
      const viewport = viewportRef.current
      const points = [...pointers.values()]
      if (viewport === null || points.length < 2) return
      const pinch = pinchRef.current
      const rect = viewport.getBoundingClientRect()
      const center = middleOf(points[0]!, points[1]!)
      const scale = clampScale(
        pinch.scale * (distanceBetween(points[0]!, points[1]!) / pinch.distance),
      )
      setView({
        scale,
        x: center.x - rect.left - pinch.worldX * scale,
        y: center.y - rect.top - pinch.worldY * scale,
      })
      return
    }
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    setView((current) => ({
      ...current,
      x: drag.originX + (point.x - drag.startX),
      y: drag.originY + (point.y - drag.startY),
    }))
  }

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current
    pointers.delete(event.pointerId)
    if (pointers.size === 0) {
      pointers.clear()
      dragRef.current = null
      pinchRef.current = null
      return
    }
    if (pointers.size === 1) {
      pinchRef.current = null
      const [remainingId, remainingPoint] = [...pointers.entries()][0]!
      startDrag(remainingId, remainingPoint)
    }
  }

  const worldWidth = layout.canvas.width * CELL_WIDTH
  const worldHeight = layout.canvas.height * CELL_HEIGHT

  return (
    <div className="tree-layout">
      <div
        ref={viewportRef}
        className="tree-viewport"
        role="region"
        aria-label={uk.treeRegion}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div
          className="tree-world"
          style={{
            width: worldWidth,
            height: worldHeight,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
        >
          <svg
            className="tree-connectors"
            width={worldWidth}
            height={worldHeight}
            viewBox={`0 0 ${worldWidth} ${worldHeight}`}
            aria-hidden="true"
          >
            {layout.connectors.map(connectorNode)}
          </svg>
          {layout.nodes.map((node: ExtNode) => {
            const summary = summaries.get(node.id)
            const isFocus = node.id === focusId
            return (
              <div
                key={node.id}
                className="tree-node"
                style={{
                  width: CARD_WIDTH,
                  height: CARD_HEIGHT,
                  transform: `translate(${node.left * CELL_WIDTH}px, ${node.top * CELL_HEIGHT}px)`,
                  zIndex: isFocus ? 2 : 1,
                }}
              >
                <button
                  type="button"
                  className={`tree-card tree-card--${node.gender}${isFocus ? ' tree-card--focus' : ''}`}
                  onClick={() => onFocusChange(node.id)}
                  aria-pressed={isFocus}
                  title={summary?.name ?? node.id}
                >
                  <span className="tree-card__name">{summary?.name ?? node.id}</span>
                  {summary !== undefined && summary.years !== '' && (
                    <span className="tree-card__years">{summary.years}</span>
                  )}
                </button>
              </div>
            )
          })}
        </div>
        <div className="tree-controls">
          <button
            type="button"
            className="tree-control"
            onClick={() => zoomFromCenter(1 / ZOOM_STEP)}
            aria-label={uk.zoomOut}
            title={uk.zoomOut}
          >
            −
          </button>
          <button
            type="button"
            className="tree-control"
            onClick={() => zoomFromCenter(ZOOM_STEP)}
            aria-label={uk.zoomIn}
            title={uk.zoomIn}
          >
            +
          </button>
          <button
            type="button"
            className="tree-control tree-control--wide"
            onClick={() => centerOnFocus(viewRef.current.scale)}
          >
            {uk.recenter}
          </button>
        </div>
        {missingNames.length > 0 && (
          <div className="tree-missing" role="status">
            {uk.notShownByLibrary} {missingNames.join(', ')}
          </div>
        )}
      </div>
    </div>
  )
}
