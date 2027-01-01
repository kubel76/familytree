import { useState, useMemo } from 'react'
import { formatGenealogyDate, type GenealogyDate } from '../core/dates.ts'
import { findDateWarnings } from '../core/warnings.ts'
import type { Event, Id, ParentLink, Person, Union, UnionMember } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import type { PersonSummary } from '../tree/card-summary.ts'
import { DateField } from './date-field.tsx'

interface PersonCardProps {
  personId: Id
  persons: readonly Person[]
  unions: readonly Union[]
  unionMembers: readonly UnionMember[]
  parentLinks: readonly ParentLink[]
  events: readonly Event[]
  summaries: ReadonlyMap<Id, PersonSummary>
  isCollapsed: boolean
  onToggleCollapse: () => void
  onFocusChange: (id: Id) => void
  onOpenCreateModal: () => void
  onOpenEditModal: () => void
  onAddParent: () => void
  onAddChild: () => void
  onRemoveParentLink: (parentId: Id, childId: Id) => void
  onAddUnion: () => void
  onRemoveUnionMember: (unionId: Id, personId: Id) => void
  onDeleteUnion: (unionId: Id) => void
  onUpdateUnionDate: (unionId: Id, date?: GenealogyDate) => void
  onDeletePerson: () => void
}

interface RelativeInfo {
  id: Id
  name: string
  relationType?: string
}

interface UnionCardInfo {
  id: Id
  typeLabel: string
  dateLabel?: string
  dateValue?: GenealogyDate
  partners: RelativeInfo[]
}

const SEX_LABELS: Record<Person['sex'], string> = {
  male: 'чоловіча',
  female: 'жіноча',
  unknown: 'невідома',
}

const UNION_TYPE_LABELS: Record<Union['type'], string> = {
  marriage: 'Шлюб',
  partnership: 'Партнерство',
  unknown: 'Союз',
}

export function PersonCard({
  personId,
  persons,
  unions,
  unionMembers,
  parentLinks,
  events,
  summaries,
  isCollapsed,
  onToggleCollapse,
  onFocusChange,
  onOpenCreateModal,
  onOpenEditModal,
  onAddParent,
  onAddChild,
  onRemoveParentLink,
  onAddUnion,
  onRemoveUnionMember,
  onDeleteUnion,
  onUpdateUnionDate,
  onDeletePerson,
}: PersonCardProps) {
  const [editingUnionId, setEditingUnionId] = useState<Id | null>(null)
  const [unionDateVal, setUnionDateVal] = useState<GenealogyDate | undefined>(undefined)

  const person = persons.find((p) => p.id === personId)
  const allWarnings = useMemo(
    () => findDateWarnings({ persons, events, parentLinks }),
    [persons, events, parentLinks],
  )
  const personWarnings = allWarnings.filter(
    (w: { personId: Id; parentId?: Id }) => w.personId === personId || w.parentId === personId,
  )
  if (person === undefined) return null

  const summary = summaries.get(personId)
  const fullName = [person.lastName, person.firstName, person.middleName]
    .filter((part) => part !== undefined && part.trim() !== '')
    .join(' ')

  const personEvents = events.filter((e) => e.personId === personId && e.isPrimary)
  const birthEvent = personEvents.find((e) => e.type === 'birth')
  const deathEvent = personEvents.find((e) => e.type === 'death')

  const parents: RelativeInfo[] = parentLinks
    .filter((link) => link.childId === personId)
    .map((link) => {
      const parent = persons.find((p) => p.id === link.parentId)
      const name = summaries.get(link.parentId)?.name ?? (parent ? `${parent.lastName} ${parent.firstName}` : link.parentId)
      const typeLabel =
        link.type === 'biological'
          ? 'біологічний'
          : link.type === 'adoption'
          ? 'усиновлення'
          : undefined
      return { id: link.parentId, name, relationType: typeLabel }
    })

  const children: RelativeInfo[] = parentLinks
    .filter((link) => link.parentId === personId)
    .map((link) => {
      const child = persons.find((p) => p.id === link.childId)
      const name = summaries.get(link.childId)?.name ?? (child ? `${child.lastName} ${child.firstName}` : link.childId)
      return { id: link.childId, name }
    })

  const personUnionIds = new Set(
    unionMembers.filter((m) => m.personId === personId).map((m) => m.unionId),
  )

  const personUnions: UnionCardInfo[] = unions
    .filter((u) => personUnionIds.has(u.id))
    .map((union) => {
      const memberPersonIds = unionMembers
        .filter((m) => m.unionId === union.id && m.personId !== personId)
        .map((m) => m.personId)
      const partners: RelativeInfo[] = memberPersonIds.map((pid) => {
        const p = persons.find((item) => item.id === pid)
        const name = summaries.get(pid)?.name ?? (p ? `${p.lastName} ${p.firstName}` : pid)
        return { id: pid, name }
      })
      const unionEvent = events.find((e) => e.unionId === union.id && e.isPrimary && e.date !== undefined)
      const dateLabel = unionEvent?.date !== undefined ? formatGenealogyDate(unionEvent.date) : undefined
      return {
        id: union.id,
        typeLabel: UNION_TYPE_LABELS[union.type],
        dateLabel,
        dateValue: unionEvent?.date,
        partners,
      }
    })

  return (
    <aside className={`person-card ${isCollapsed ? 'person-card--collapsed' : ''}`} aria-label={uk.cardRegion}>
      <div className="person-card__header">
        <button
          type="button"
          className="person-card__toggle"
          aria-label={isCollapsed ? uk.expandCard : uk.collapseCard}
          onClick={onToggleCollapse}
        >
          {isCollapsed ? '◀' : '▶'}
        </button>
        {!isCollapsed && (
          <div className="person-card__header-main">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h2 className="person-card__title">{uk.cardTitle}</h2>
              {personWarnings.length > 0 && (
                <span
                  style={{
                    background: '#fef2f2',
                    color: '#b91c1c',
                    border: '1px solid #f87171',
                    borderRadius: '9999px',
                    padding: '1px 8px',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                  title={`${personWarnings.length} попереджень`}
                >
                  ⚠️ {personWarnings.length}
                </span>
              )}
            </div>
            <div className="person-card__actions">
              <button
                type="button"
                className="button button--secondary person-card__add-btn"
                onClick={onOpenEditModal}
              >
                {uk.editPerson}
              </button>
              <button
                type="button"
                className="button button--primary person-card__add-btn"
                onClick={onOpenCreateModal}
              >
                {uk.addPerson}
              </button>
            </div>
          </div>
        )}
      </div>

      {!isCollapsed && (
        <div className="person-card__content">
          <div className="person-card__section">
            <h3 className="person-card__name">{fullName !== '' ? fullName : person.id}</h3>
            {person.birthLastName !== undefined && person.birthLastName.trim() !== '' && (
              <p className="person-card__meta">
                {uk.birthLastName}: {person.birthLastName}
              </p>
            )}
            <p className="person-card__meta">
              {uk.sex}: {SEX_LABELS[person.sex]}
            </p>
            {summary?.years !== '' && (
              <p className="person-card__meta">
                {uk.years}: {summary?.years}
              </p>
            )}
            {birthEvent?.date !== undefined && (
              <p className="person-card__meta">
                {uk.birth}: {formatGenealogyDate(birthEvent.date)}
              </p>
            )}
            {deathEvent?.date !== undefined && (
              <p className="person-card__meta">
                {uk.death}: {formatGenealogyDate(deathEvent.date)}
              </p>
            )}
          </div>

          {person.biography !== undefined && person.biography.trim() !== '' && (
            <div className="person-card__section">
              <h4 className="person-card__subtitle">{uk.biography}</h4>
              <p className="person-card__bio">{person.biography}</p>
            </div>
          )}

          {personWarnings.length > 0 && (
            <div className="person-card__section" style={{ background: '#fef2f2', border: '1px solid #f87171', borderRadius: '8px', padding: '10px' }}>
              <h4 className="person-card__subtitle" style={{ color: '#b91c1c', marginBottom: '6px' }}>{uk.warningsTitle}</h4>
              <ul className="person-card__list">
                {personWarnings.map((w: { code: string; parentId?: Id }, index: number) => {
                  const label = (uk as Record<string, string>)[w.code] ?? w.code
                  const relatedPerson = w.parentId !== undefined && w.parentId !== personId ? persons.find((p) => p.id === w.parentId) : undefined
                  const relatedName = relatedPerson !== undefined ? ` (${relatedPerson.lastName} ${relatedPerson.firstName})` : ''
                  return (
                    <li key={`${w.code}-${w.parentId ?? index}`} className="person-card__item" style={{ fontSize: '13.5px', color: '#991b1b' }}>
                      ⚠️ {label}{relatedName}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          <div className="person-card__section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <h4 className="person-card__subtitle" style={{ margin: 0 }}>{uk.parents}</h4>
              <button
                type="button"
                className="button button--secondary person-card__add-btn"
                onClick={onAddParent}
              >
                + {uk.addFather} / {uk.addMother}
              </button>
            </div>
            {parents.length === 0 ? (
              <p className="person-card__empty">{uk.noParents}</p>
            ) : (
              <ul className="person-card__list">
                {parents.map((parent) => (
                  <li key={parent.id} className="person-card__item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <button
                        type="button"
                        className="person-card__link"
                        onClick={() => onFocusChange(parent.id)}
                      >
                        {parent.name}
                      </button>
                      {parent.relationType !== undefined && (
                        <span className="person-card__tag"> ({parent.relationType})</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="person-card__link"
                      style={{ color: '#b91c1c', fontSize: '12px' }}
                      title={uk.removeLink}
                      onClick={() => onRemoveParentLink(parent.id, personId)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="person-card__section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <h4 className="person-card__subtitle" style={{ margin: 0 }}>{uk.unions}</h4>
              <button
                type="button"
                className="button button--secondary person-card__add-btn"
                onClick={onAddUnion}
              >
                + {uk.addUnion}
              </button>
            </div>
            {personUnions.length === 0 ? (
              <p className="person-card__empty">{uk.noUnions}</p>
            ) : (
              <ul className="person-card__list">
                {personUnions.map((union) => (
                  <li key={union.id} className="person-card__item person-card__item--block">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <strong>{union.typeLabel}</strong>
                        {union.dateLabel !== undefined && <span> ({union.dateLabel})</span>}
                      </div>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="person-card__link"
                          style={{ fontSize: '12px' }}
                          onClick={() => {
                            setEditingUnionId(union.id)
                            setUnionDateVal(union.dateValue)
                          }}
                        >
                          {uk.editUnionDate}
                        </button>
                        <button
                          type="button"
                          className="person-card__link"
                          style={{ color: '#b91c1c', fontSize: '12px' }}
                          title={uk.removeUnion}
                          onClick={() => onDeleteUnion(union.id)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {editingUnionId === union.id && (
                      <div style={{ marginTop: '8px', padding: '6px', background: '#f8fafc', borderRadius: '6px' }}>
                        <DateField
                          label={uk.editUnionDate}
                          value={unionDateVal}
                          onChange={setUnionDateVal}
                        />
                        <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                          <button
                            type="button"
                            className="button button--primary"
                            style={{ fontSize: '12px', padding: '2px 8px' }}
                            onClick={() => {
                              onUpdateUnionDate(union.id, unionDateVal)
                              setEditingUnionId(null)
                            }}
                          >
                            {uk.save}
                          </button>
                          <button
                            type="button"
                            className="button button--secondary"
                            style={{ fontSize: '12px', padding: '2px 8px' }}
                            onClick={() => setEditingUnionId(null)}
                          >
                            {uk.cancel}
                          </button>
                        </div>
                      </div>
                    )}

                    {union.partners.length > 0 && (
                      <div className="person-card__sublist">
                        <span>{uk.partner}: </span>
                        {union.partners.map((partner, idx) => (
                          <span key={partner.id}>
                            {idx > 0 && ', '}
                            <button
                              type="button"
                              className="person-card__link"
                              onClick={() => onFocusChange(partner.id)}
                            >
                              {partner.name}
                            </button>
                            <button
                              type="button"
                              className="person-card__link"
                              style={{ color: '#b91c1c', fontSize: '11px', marginLeft: '4px' }}
                              title={uk.removeMember}
                              onClick={() => onRemoveUnionMember(union.id, partner.id)}
                            >
                              [✕]
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

           <div className="person-card__section">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <h4 className="person-card__subtitle" style={{ margin: 0 }}>{uk.children}</h4>
              <button
                type="button"
                className="button button--secondary person-card__add-btn"
                onClick={onAddChild}
              >
                + {uk.addChild}
              </button>
            </div>
            {children.length === 0 ? (
              <p className="person-card__empty">{uk.noChildren}</p>
            ) : (
              <ul className="person-card__list">
                {children.map((child) => (
                  <li key={child.id} className="person-card__item" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <button
                        type="button"
                        className="person-card__link"
                        onClick={() => onFocusChange(child.id)}
                      >
                        {child.name}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="person-card__link"
                      style={{ color: '#b91c1c', fontSize: '12px' }}
                      title={uk.removeLink}
                      onClick={() => onRemoveParentLink(personId, child.id)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="person-card__footer" style={{ marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid #e2e8f0' }}>
            <button
              type="button"
              className="button"
              style={{ width: '100%', background: '#fef2f2', borderColor: '#f87171', color: '#b91c1c' }}
              onClick={onDeletePerson}
            >
              {uk.deletePerson}
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
