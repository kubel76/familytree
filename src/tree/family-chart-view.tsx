import { useEffect, useMemo, useRef, useState } from 'react'
import { createChart } from 'family-chart'
import 'family-chart/styles/family-chart.css'
import type { TreeDatum } from 'family-chart'
import type { Event, Id } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import type { PersonSummary } from './card-summary.ts'
import { toFamilyChartData } from './family-chart-adapter.ts'
import type { VisibleFamily } from './select-visible.ts'

interface FamilyChartViewProps {
  visible: VisibleFamily
  events: readonly Event[]
  focusId: Id
  summaries: ReadonlyMap<Id, PersonSummary>
  onFocusChange: (personId: Id) => void
}

export function FamilyChartView({
  visible,
  events,
  focusId,
  summaries,
  onFocusChange,
}: FamilyChartViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [renderedIds, setRenderedIds] = useState<ReadonlySet<Id>>(new Set())
  const data = useMemo(() => toFamilyChartData(visible, events), [visible, events])

  const missingNames = useMemo(
    () =>
      visible.persons
        .filter((person) => !renderedIds.has(person.id))
        .map((person) => summaries.get(person.id)?.name ?? person.id)
        .sort((a, b) => a.localeCompare(b, 'uk')),
    [visible.persons, renderedIds, summaries],
  )

  useEffect(() => {
    const container = containerRef.current
    if (container === null) return
    const chart = createChart(container, structuredClone(data))
    chart
      .setTransitionTime(0)
      .setSingleParentEmptyCard(false)
      .setShowSiblingsOfMain(true)
    chart.updateMainId(focusId)
    const card = chart.setCardHtml()
    card.setCardDisplay([['name'], ['years']])
    card.setCardDim({ w: 190, h: 88 })
    card.setStyle('rect')
    card.setOnCardClick((_event: MouseEvent, datum: TreeDatum) => {
      onFocusChange(datum.data.id)
    })
    chart.updateTree({ initial: true, tree_position: 'fit' })
    const tree = chart.store.getTree()
    setRenderedIds(new Set(tree?.data.map((datum) => datum.data.id) ?? []))
    return () => {
      container.replaceChildren()
    }
  }, [data, focusId, onFocusChange])

  return (
    <div className="tree-layout">
      <div
        ref={containerRef}
        className="family-chart f3"
        role="region"
        aria-label={uk.treeRegion}
      />
      {missingNames.length > 0 && (
        <div className="tree-missing" role="status">
          {uk.notShownByLibrary} {missingNames.join(', ')}
        </div>
      )}
    </div>
  )
}
