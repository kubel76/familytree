import { useEffect, useMemo, useState } from 'react'
import type { Event, Id } from './core/types.ts'
import { uk } from './i18n/uk.ts'
import { MemoryRepository } from './storage/memory-repository.ts'
import { summarizePersons, type PersonSummary } from './tree/card-summary.ts'
import { FamilyChartView } from './tree/family-chart-view.tsx'
import { RelativesTreeView } from './tree/relatives-tree-view.tsx'
import { FOCUS_PERSON_ID, seedSampleFamily } from './tree/sample-family.ts'
import { selectVisibleFamily, type FamilySnapshot } from './tree/select-visible.ts'

const MAX_DEPTH = 4

type Tab = 'relatives' | 'familyChart'

interface LoadedFamily {
  family: FamilySnapshot
  events: Event[]
}

interface DepthStepperProps {
  label: string
  value: number
  onChange: (value: number) => void
}

function DepthStepper({ label, value, onChange }: DepthStepperProps) {
  return (
    <div className="control">
      <span className="control__label">{label}</span>
      <div className="stepper">
        <button
          type="button"
          className="stepper__button"
          aria-label={`${label}: ${uk.decrease}`}
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
        >
          −
        </button>
        <span className="stepper__value">{value}</span>
        <button
          type="button"
          className="stepper__button"
          aria-label={`${label}: ${uk.increase}`}
          onClick={() => onChange(Math.min(MAX_DEPTH, value + 1))}
          disabled={value >= MAX_DEPTH}
        >
          +
        </button>
      </div>
    </div>
  )
}

function App() {
  const [loaded, setLoaded] = useState<LoadedFamily | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [tab, setTab] = useState<Tab>('relatives')
  const [focusId, setFocusId] = useState<Id>(FOCUS_PERSON_ID)
  const [ancestorsDepth, setAncestorsDepth] = useState(2)
  const [descendantsDepth, setDescendantsDepth] = useState(2)

  useEffect(() => {
    let cancelled = false
    const repository = new MemoryRepository()
    const load = async () => {
      try {
        await seedSampleFamily(repository)
        const [persons, unions, parentLinks, events] = await Promise.all([
          repository.listPersons(),
          repository.listUnions(),
          repository.listParentLinks(),
          repository.listEvents(),
        ])
        const unionMembers = (
          await Promise.all(unions.map((union) => repository.listUnionMembers(union.id)))
        ).flat()
        if (!cancelled) {
          setLoaded({
            family: { persons, unions, unionMembers, parentLinks },
            events,
          })
        }
      } catch (error) {
        console.error(error)
        if (!cancelled) setLoadFailed(true)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const summaries = useMemo(
    () =>
      loaded === null
        ? new Map<Id, PersonSummary>()
        : summarizePersons(loaded.family.persons, loaded.events),
    [loaded],
  )

  const visible = useMemo(
    () =>
      loaded === null
        ? null
        : selectVisibleFamily(loaded.family, focusId, ancestorsDepth, descendantsDepth),
    [loaded, focusId, ancestorsDepth, descendantsDepth],
  )

  const focusOptions = useMemo(() => {
    if (loaded === null) return []
    return loaded.family.persons
      .map((person) => {
        const summary = summaries.get(person.id)
        const name = summary?.name ?? person.id
        const label =
          summary !== undefined && summary.years !== ''
            ? `${name} (${summary.years})`
            : name
        return { id: person.id, label }
      })
      .sort((a, b) => a.label.localeCompare(b.label, 'uk'))
  }, [loaded, summaries])

  if (loadFailed) {
    return (
      <main className="app app--message">
        <p className="message">{uk.loadFailed}</p>
      </main>
    )
  }

  if (loaded === null || visible === null) {
    return (
      <main className="app app--message">
        <p className="message">{uk.loading}</p>
      </main>
    )
  }

  return (
    <main className="app">
      <header className="app__header">
        <h1 className="app__title">{uk.appTitle}</h1>
      </header>
      <section className="app__controls">
        <label className="control">
          <span className="control__label">{uk.focusLabel}</span>
          <select
            className="control__select"
            value={focusId}
            onChange={(event) => setFocusId(event.target.value)}
          >
            {focusOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <DepthStepper label={uk.ancestors} value={ancestorsDepth} onChange={setAncestorsDepth} />
        <DepthStepper
          label={uk.descendants}
          value={descendantsDepth}
          onChange={setDescendantsDepth}
        />
      </section>
      <nav className="tabs" role="tablist" aria-label={uk.tabsLabel}>
        <button
          type="button"
          role="tab"
          className={`tab${tab === 'relatives' ? ' tab--active' : ''}`}
          aria-selected={tab === 'relatives'}
          onClick={() => setTab('relatives')}
        >
          {uk.tabs.relatives}
        </button>
        <button
          type="button"
          role="tab"
          className={`tab${tab === 'familyChart' ? ' tab--active' : ''}`}
          aria-selected={tab === 'familyChart'}
          onClick={() => setTab('familyChart')}
        >
          {uk.tabs.familyChart}
        </button>
      </nav>
      <section className="workspace" role="tabpanel">
        {tab === 'relatives' ? (
          <RelativesTreeView
            visible={visible}
            events={loaded.events}
            focusId={focusId}
            summaries={summaries}
            onFocusChange={setFocusId}
          />
        ) : (
          <FamilyChartView
            visible={visible}
            events={loaded.events}
            focusId={focusId}
            summaries={summaries}
            onFocusChange={setFocusId}
          />
        )}
      </section>
    </main>
  )
}

export default App
