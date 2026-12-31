import { calculateTree } from 'family-chart'
import { describe, expect, it } from 'vitest'
import { summarizePersons } from './card-summary.ts'
import { toFamilyChartData, type FamilyChartDatum } from './family-chart-adapter.ts'
import { listMissingPeople } from './missing-people.ts'
import {
  FOCUS_PERSON_ID,
  SAMPLE_EVENTS,
  SAMPLE_PARENT_LINKS,
  SAMPLE_PERSONS,
  SAMPLE_UNION_MEMBERS,
  SAMPLE_UNIONS,
} from './sample-family.ts'
import { selectVisibleFamily, type FamilySnapshot } from './select-visible.ts'

const family: FamilySnapshot = {
  persons: SAMPLE_PERSONS,
  unions: SAMPLE_UNIONS,
  unionMembers: SAMPLE_UNION_MEMBERS,
  parentLinks: SAMPLE_PARENT_LINKS,
}

const summaries = summarizePersons(SAMPLE_PERSONS, SAMPLE_EVENTS)

function renderedIdsFor(focusId: string, ancestorsDepth: number, descendantsDepth: number) {
  const visible = selectVisibleFamily(family, focusId, ancestorsDepth, descendantsDepth)
  const data = structuredClone(toFamilyChartData(visible, SAMPLE_EVENTS))
  const tree = calculateTree(data as FamilyChartDatum[], {
    main_id: focusId,
    show_siblings_of_main: true,
    single_parent_empty_card: false,
  })
  return {
    visible,
    renderedIds: new Set(tree.data.map((datum) => datum.data.id)),
  }
}

describe('listMissingPeople', () => {
  it('labels hidden people in the complex sample case', () => {
    const { visible, renderedIds } = renderedIdsFor(FOCUS_PERSON_ID, 2, 2)
    const missing = listMissingPeople(visible, renderedIds, FOCUS_PERSON_ID, summaries)

    expect(missing).toHaveLength(3)
    expect(missing).toEqual(
      expect.arrayContaining([
        { id: 'p09', name: 'Світлана Шевченко', relationship: 'друга дружина батька' },
        { id: 'p10', name: 'Микола Ткаченко', relationship: 'другий чоловік матері' },
        { id: 'p17', name: 'Олег Коваленко', relationship: 'брат по усиновлювачах' },
      ]),
    )
    expect(missing.map((person) => person.name)).toEqual(
      [...missing.map((person) => person.name)].sort((left, right) => left.localeCompare(right, 'uk')),
    )
  })

  it('returns an empty list when every visible person is rendered', () => {
    const { visible } = renderedIdsFor(FOCUS_PERSON_ID, 2, 2)
    const allVisibleIds = new Set(visible.persons.map((person) => person.id))
    expect(listMissingPeople(visible, allVisibleIds, FOCUS_PERSON_ID, summaries)).toEqual([])
  })

  it('omits the relationship when existing links do not determine one', () => {
    const visible = {
      persons: [SAMPLE_PERSONS[0]!, SAMPLE_PERSONS[1]!],
      unions: [],
      unionMembers: [],
      parentLinks: [],
    }
    const missing = listMissingPeople(visible, new Set(['p01']), 'p01', summaries)
    expect(missing).toEqual([{ id: 'p02', name: 'Ольга Шевченко' }])
  })
})
