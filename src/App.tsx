import { useEffect, useMemo, useRef, useState } from 'react'
import type { Event, Id, Person } from './core/types.ts'
import { devUk, uk } from './i18n/uk.ts'
import { createRepository } from './storage/create-repository.ts'
import { isDomainError } from './storage/errors.ts'
import type { Repository } from './storage/repository.ts'
import { summarizePersons, type PersonSummary } from './tree/card-summary.ts'
import { FamilyChartView } from './tree/family-chart-view.tsx'
import { selectVisibleFamily, type FamilySnapshot } from './tree/select-visible.ts'
import { PersonCard } from './features/person-card.tsx'
import { PersonForm } from './features/person-form.tsx'
import { PersonSearch } from './features/person-search.tsx'
import { AddRelationModal } from './features/add-relation-modal.tsx'
import { AddUnionModal } from './features/add-union-modal.tsx'
import { ConfirmModal } from './features/confirm-modal.tsx'
import type { NewPerson, ParentLinkType, UnionType } from './core/types.ts'
import type { GenealogyDate } from './core/dates.ts'

const MAX_DEPTH = 4
const DEFAULT_FOCUS_PERSON_ID: Id = 'p13'

interface LoadedFamily {
  family: FamilySnapshot
  events: Event[]
}

interface LoadError {
  title: string
  detail: string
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

async function loadFamily(repository: Repository): Promise<LoadedFamily> {
  const [persons, unions, parentLinks, events] = await Promise.all([
    repository.listPersons(),
    repository.listUnions(),
    repository.listParentLinks(),
    repository.listEvents(),
  ])
  const unionMembers = (
    await Promise.all(unions.map((union) => repository.listUnionMembers(union.id)))
  ).flat()
  return { family: { persons, unions, unionMembers, parentLinks }, events }
}

function resolveFocus(persons: readonly Person[], preferred: Id): Id {
  if (persons.some((person) => person.id === preferred)) return preferred
  if (persons.some((person) => person.id === DEFAULT_FOCUS_PERSON_ID)) {
    return DEFAULT_FOCUS_PERSON_ID
  }
  return persons[0]?.id ?? ''
}

function describeError(error: unknown, title: string): LoadError {
  const fallbackTitle = title
  if (isDomainError(error, 'database-open-failed')) {
    return { title: uk.databaseOpenError, detail: error.message }
  }
  const detail = error instanceof Error ? error.message : String(error)
  return { title: fallbackTitle, detail }
}

function App() {
  const [loaded, setLoaded] = useState<LoadedFamily | null>(null)
  const [loadError, setLoadError] = useState<LoadError | null>(null)
  const [seeding, setSeeding] = useState(false)
  const [focusId, setFocusId] = useState<Id>('')
  const [ancestorsDepth, setAncestorsDepth] = useState(2)
  const [descendantsDepth, setDescendantsDepth] = useState(2)
  const [isCardCollapsed, setIsCardCollapsed] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [relationModalType, setRelationModalType] = useState<'parent' | 'child' | null>(null)
  const [isAddUnionModalOpen, setIsAddUnionModalOpen] = useState(false)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const repositoryRef = useRef<Repository | null>(null)

  useEffect(() => {
    let cancelled = false
    const init = async () => {
      try {
        const repository = await createRepository()
        if (cancelled) return
        repositoryRef.current = repository
        const next = await loadFamily(repository)
        if (cancelled) return
        setLoaded(next)
        setFocusId((current) => resolveFocus(next.family.persons, current))
      } catch (error) {
        console.error(error)
        if (cancelled) return
        setLoadError(describeError(error, uk.loadFailed))
      }
    }
    void init()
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

  const focusExists =
    loaded !== null && loaded.family.persons.some((person) => person.id === focusId)
  const visible = useMemo(
    () =>
      loaded === null || !focusExists
        ? null
        : selectVisibleFamily(loaded.family, focusId, ancestorsDepth, descendantsDepth),
    [loaded, focusExists, focusId, ancestorsDepth, descendantsDepth],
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

  const handleSeed = async () => {
    const repository = repositoryRef.current
    if (repository === null || seeding) return
    setSeeding(true)
    try {
      const { seedSampleFamily } = await import('./tree/sample-family.ts')
      await seedSampleFamily(repository)
      const next = await loadFamily(repository)
      setLoaded(next)
      setFocusId(resolveFocus(next.family.persons, DEFAULT_FOCUS_PERSON_ID))
    } catch (error) {
      console.error(error)
      setLoadError(describeError(error, devUk?.seedFailed ?? uk.loadFailed))
    } finally {
      setSeeding(false)
    }
  }

  const handleCreatePerson = async (
    input: NewPerson,
    birthDate?: GenealogyDate,
    deathDate?: GenealogyDate,
  ) => {
    const repository = repositoryRef.current
    if (repository === null) return
    const created = await repository.createPerson(input)
    if (birthDate !== undefined) {
      await repository.createEvent({
        personId: created.id,
        type: 'birth',
        date: birthDate,
        isPrimary: true,
      })
    }
    if (deathDate !== undefined) {
      await repository.createEvent({
        personId: created.id,
        type: 'death',
        date: deathDate,
        isPrimary: true,
      })
    }
    const next = await loadFamily(repository)
    setLoaded(next)
    setFocusId(created.id)
    setIsCreateModalOpen(false)
  }

  const handleUpdatePerson = async (
    input: NewPerson,
    birthDate?: GenealogyDate,
    deathDate?: GenealogyDate,
  ) => {
    const repository = repositoryRef.current
    if (repository === null) return
    const updated = await repository.updatePerson({
      id: focusId,
      lastName: input.lastName,
      firstName: input.firstName,
      ...(input.middleName !== undefined ? { middleName: input.middleName } : {}),
      ...(input.birthLastName !== undefined ? { birthLastName: input.birthLastName } : {}),
      sex: input.sex,
      ...(input.biography !== undefined ? { biography: input.biography } : {}),
    })

    const existingEvents = loaded?.events.filter((e) => e.personId === focusId && e.isPrimary) ?? []
    const existingBirth = existingEvents.find((e) => e.type === 'birth')
    const existingDeath = existingEvents.find((e) => e.type === 'death')

    if (birthDate !== undefined) {
      if (existingBirth !== undefined) {
        await repository.updateEvent({ ...existingBirth, date: birthDate })
      } else {
        await repository.createEvent({
          personId: updated.id,
          type: 'birth',
          date: birthDate,
          isPrimary: true,
        })
      }
    } else if (existingBirth !== undefined) {
      await repository.deleteEvent(existingBirth.id)
    }

    if (deathDate !== undefined) {
      if (existingDeath !== undefined) {
        await repository.updateEvent({ ...existingDeath, date: deathDate })
      } else {
        await repository.createEvent({
          personId: updated.id,
          type: 'death',
          date: deathDate,
          isPrimary: true,
        })
      }
    } else if (existingDeath !== undefined) {
      await repository.deleteEvent(existingDeath.id)
    }

    const next = await loadFamily(repository)
    setLoaded(next)
    setIsEditModalOpen(false)
  }

  const handleAddRelation = async (
    target: { type: 'new'; person: { firstName: string; lastName: string; sex: Person['sex'] } } | { type: 'existing'; personId: string },
    linkType: ParentLinkType,
    unionId?: string,
  ) => {
    const repository = repositoryRef.current
    if (repository === null || relationModalType === null) return

    let relatedId: string
    if (target.type === 'existing') {
      relatedId = target.personId
    } else {
      const created = await repository.createPerson({
        firstName: target.person.firstName,
        lastName: target.person.lastName,
        sex: target.person.sex,
      })
      relatedId = created.id
    }

    if (relationModalType === 'parent') {
      await repository.addParentLink({
        parentId: relatedId,
        childId: focusId,
        type: linkType,
        ...(unionId !== undefined && unionId !== '' ? { unionId } : {}),
      })
    } else {
      await repository.addParentLink({
        parentId: focusId,
        childId: relatedId,
        type: linkType,
      })
    }

    const next = await loadFamily(repository)
    setLoaded(next)
    setRelationModalType(null)
  }

  const handleRemoveParentLink = async (parentId: Id, childId: Id) => {
    const repository = repositoryRef.current
    if (repository === null) return
    await repository.removeParentLink(parentId, childId)
    const next = await loadFamily(repository)
    setLoaded(next)
  }

  const handleAddUnion = async (
    unionType: UnionType,
    partnerTarget: { type: 'new'; person: { firstName: string; lastName: string; sex: Person['sex'] } } | { type: 'existing'; personId: string },
  ) => {
    const repository = repositoryRef.current
    if (repository === null) return

    let partnerId: string
    if (partnerTarget.type === 'existing') {
      partnerId = partnerTarget.personId
    } else {
      const created = await repository.createPerson({
        firstName: partnerTarget.person.firstName,
        lastName: partnerTarget.person.lastName,
        sex: partnerTarget.person.sex,
      })
      partnerId = created.id
    }

    const union = await repository.createUnion({ type: unionType })
    await repository.addUnionMember(union.id, focusId)
    await repository.addUnionMember(union.id, partnerId)

    const next = await loadFamily(repository)
    setLoaded(next)
    setIsAddUnionModalOpen(false)
  }

  const handleRemoveUnionMember = async (unionId: Id, personId: Id) => {
    const repository = repositoryRef.current
    if (repository === null) return
    await repository.removeUnionMember(unionId, personId)
    const next = await loadFamily(repository)
    setLoaded(next)
  }

  const handleDeleteUnion = async (unionId: Id) => {
    const repository = repositoryRef.current
    if (repository === null) return
    await repository.deleteUnion(unionId)
    const next = await loadFamily(repository)
    setLoaded(next)
  }

  const handleUpdateUnionDate = async (unionId: Id, date?: GenealogyDate) => {
    const repository = repositoryRef.current
    if (repository === null || loaded === null) return

    const existingEvents = loaded.events.filter((e) => e.unionId === unionId && e.isPrimary)
    const unionTypeEventMap: Record<string, 'marriage' | 'divorce' | 'other'> = {
      marriage: 'marriage',
      partnership: 'marriage',
      unknown: 'other',
    }
    const unionObj = loaded.family.unions.find((u) => u.id === unionId)
    const eventType = unionObj !== undefined ? unionTypeEventMap[unionObj.type] ?? 'marriage' : 'marriage'
    const existingEvent = existingEvents.find((e) => e.type === eventType)

    if (date !== undefined) {
      if (existingEvent !== undefined) {
        await repository.updateEvent({ ...existingEvent, date })
      } else {
        await repository.createEvent({
          unionId,
          type: eventType,
          date,
          isPrimary: true,
        })
      }
    } else if (existingEvent !== undefined) {
      await repository.deleteEvent(existingEvent.id)
    }

    const next = await loadFamily(repository)
    setLoaded(next)
  }

  const handleDeletePerson = async () => {
    const repository = repositoryRef.current
    if (repository === null || loaded === null) return
    await repository.deletePerson(focusId)
    const next = await loadFamily(repository)
    setLoaded(next)
    setIsDeleteConfirmOpen(false)
    if (next.family.persons.length === 0) {
      setFocusId('')
    } else {
      const nextFocus = next.family.persons.find((p) => p.id === DEFAULT_FOCUS_PERSON_ID)?.id ?? next.family.persons[0]?.id ?? ''
      setFocusId(nextFocus)
    }
  }

  const currentFocusPerson = loaded?.family.persons.find((p) => p.id === focusId)
  const currentFocusEvents = loaded?.events.filter((e) => e.personId === focusId && e.isPrimary) ?? []
  const currentFocusBirth = currentFocusEvents.find((e) => e.type === 'birth')?.date
  const currentFocusDeath = currentFocusEvents.find((e) => e.type === 'death')?.date

  if (loadError !== null) {
    return (
      <main className="app app--message">
        <p className="message message--error">{loadError.title}</p>
        {loadError.detail !== '' && <p className="message message--detail">{loadError.detail}</p>}
      </main>
    )
  }

  if (loaded === null) {
    return (
      <main className="app app--message">
        <p className="message">{uk.loading}</p>
      </main>
    )
  }

  if (loaded.family.persons.length === 0) {
    return (
      <main className="app app--message">
        <p className="message">{uk.emptyFamily}</p>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
          <button
            type="button"
            className="button button--primary"
            onClick={() => setIsCreateModalOpen(true)}
          >
            {uk.addFirstPerson}
          </button>
          {import.meta.env.DEV && devUk !== null && (
            <button
              type="button"
              className="dev-button"
              onClick={() => void handleSeed()}
              disabled={seeding}
            >
              {devUk.seedSampleFamily}
            </button>
          )}
        </div>
        {isCreateModalOpen && (
          <div className="modal-backdrop">
            <PersonForm
              submitLabel={uk.addPerson}
              onSave={handleCreatePerson}
              onCancel={() => setIsCreateModalOpen(false)}
            />
          </div>
        )}
      </main>
    )
  }

  if (visible === null) {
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <PersonSearch
            persons={loaded.family.persons}
            onSelect={(id) => setFocusId(id)}
          />
          <button
            type="button"
            className="button button--primary"
            onClick={() => setIsCreateModalOpen(true)}
          >
            {uk.addPerson}
          </button>
        </div>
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
      <section className="workspace">
        <FamilyChartView
          visible={visible}
          events={loaded.events}
          focusId={focusId}
          summaries={summaries}
          onFocusChange={setFocusId}
        />
        <PersonCard
          personId={focusId}
          persons={loaded.family.persons}
          unions={loaded.family.unions}
          unionMembers={loaded.family.unionMembers}
          parentLinks={loaded.family.parentLinks}
          events={loaded.events}
          summaries={summaries}
          isCollapsed={isCardCollapsed}
          onToggleCollapse={() => setIsCardCollapsed(!isCardCollapsed)}
          onFocusChange={setFocusId}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
          onOpenEditModal={() => setIsEditModalOpen(true)}
          onAddParent={() => setRelationModalType('parent')}
          onAddChild={() => setRelationModalType('child')}
          onRemoveParentLink={(pId, cId) => void handleRemoveParentLink(pId, cId)}
          onAddUnion={() => setIsAddUnionModalOpen(true)}
          onRemoveUnionMember={(uId, pId) => void handleRemoveUnionMember(uId, pId)}
          onDeleteUnion={(uId) => void handleDeleteUnion(uId)}
          onUpdateUnionDate={(uId, date) => void handleUpdateUnionDate(uId, date)}
          onDeletePerson={() => setIsDeleteConfirmOpen(true)}
        />
      </section>
      {isCreateModalOpen && (
        <div className="modal-backdrop">
          <PersonForm
            submitLabel={uk.addPerson}
            onSave={handleCreatePerson}
            onCancel={() => setIsCreateModalOpen(false)}
          />
        </div>
      )}
      {isEditModalOpen && currentFocusPerson !== undefined && (
        <div className="modal-backdrop">
          <PersonForm
            initialValues={{
              lastName: currentFocusPerson.lastName,
              firstName: currentFocusPerson.firstName,
              ...(currentFocusPerson.middleName !== undefined ? { middleName: currentFocusPerson.middleName } : {}),
              ...(currentFocusPerson.birthLastName !== undefined ? { birthLastName: currentFocusPerson.birthLastName } : {}),
              sex: currentFocusPerson.sex,
              ...(currentFocusPerson.biography !== undefined ? { biography: currentFocusPerson.biography } : {}),
              ...(currentFocusBirth !== undefined ? { birthDate: currentFocusBirth } : {}),
              ...(currentFocusDeath !== undefined ? { deathDate: currentFocusDeath } : {}),
            }}
            submitLabel={uk.save}
            onSave={handleUpdatePerson}
            onCancel={() => setIsEditModalOpen(false)}
          />
        </div>
      )}
      {isDeleteConfirmOpen && (
        <ConfirmModal
          title={uk.deletePersonTitle}
          message={uk.deletePersonConfirmMessage}
          confirmLabel={uk.deletePerson}
          onConfirm={() => void handleDeletePerson()}
          onCancel={() => setIsDeleteConfirmOpen(false)}
        />
      )}
      {relationModalType !== null && (
        <AddRelationModal
          title={relationModalType === 'parent' ? `${uk.addFather} / ${uk.addMother}` : uk.addChild}
          persons={loaded.family.persons.filter((p) => p.id !== focusId)}
          unions={
            relationModalType === 'parent'
              ? loaded.family.unions.filter((u) =>
                  loaded.family.unionMembers.some(
                    (m) => m.unionId === u.id && m.personId === focusId,
                  ),
                )
              : undefined
          }
          allowUnionSelect={relationModalType === 'parent'}
          onSave={handleAddRelation}
          onCancel={() => setRelationModalType(null)}
        />
      )}
      {isAddUnionModalOpen && (
        <AddUnionModal
          persons={loaded.family.persons.filter((p) => p.id !== focusId)}
          onSave={handleAddUnion}
          onCancel={() => setIsAddUnionModalOpen(false)}
        />
      )}
    </main>
  )
}

export default App
