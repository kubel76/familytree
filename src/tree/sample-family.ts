import type { GenealogyDate } from '../core/dates.ts'
import type {
  Event,
  Id,
  ParentLink,
  Person,
  Sex,
  Union,
  UnionMember,
} from '../core/types.ts'
import type { Repository } from '../storage/repository.ts'

export const FOCUS_PERSON_ID: Id = 'p13'

interface SamplePersonSpec {
  id: Id
  firstName: string
  lastName: string
  sex: Sex
  birth: string
  death?: string
  middleName?: string
  birthLastName?: string
  biography?: string
}

const personSpecs: readonly SamplePersonSpec[] = [
  { id: 'p01', firstName: 'Петро', lastName: 'Шевченко', middleName: 'Іванович', sex: 'male', birth: '1928', death: '2005-08-30' },
  { id: 'p02', firstName: 'Ольга', lastName: 'Шевченко', middleName: 'Семенівна', birthLastName: 'Ковальчук', sex: 'female', birth: '1930-07', death: '2010' },
  { id: 'p03', firstName: 'Василь', lastName: 'Бондаренко', sex: 'male', birth: '1932', death: '2015-03-10' },
  { id: 'p04', firstName: 'Надія', lastName: 'Бондаренко', birthLastName: 'Гончар', sex: 'female', birth: '1935-09-05', death: '2020' },
  { id: 'p05', firstName: 'Іван', lastName: 'Шевченко', middleName: 'Петрович', sex: 'male', birth: '1955-02-10' },
  { id: 'p06', firstName: 'Ганна', lastName: 'Шевченко', sex: 'female', birth: '1958-06' },
  { id: 'p07', firstName: 'Марія', lastName: 'Бондаренко', middleName: 'Василівна', sex: 'female', birth: '1958-11-25' },
  { id: 'p08', firstName: 'Олексій', lastName: 'Бондаренко', sex: 'male', birth: '1961' },
  { id: 'p09', firstName: 'Світлана', lastName: 'Шевченко', birthLastName: 'Кравчук', sex: 'female', birth: '1957-01-15' },
  { id: 'p10', firstName: 'Микола', lastName: 'Ткаченко', sex: 'male', birth: '1957-05-30' },
  { id: 'p11', firstName: 'Тарас', lastName: 'Коваленко', sex: 'male', birth: '1950-03-03' },
  { id: 'p12', firstName: 'Людмила', lastName: 'Коваленко', birthLastName: 'Савченко', sex: 'female', birth: '1955-10-12' },
  {
    id: 'p13',
    firstName: 'Олена',
    lastName: 'Шевченко',
    middleName: 'Іванівна',
    sex: 'female',
    birth: '1985-05-14',
    biography: 'Усиновлена родиною Коваленків; біологічні батьки — Іван Шевченко та Марія Бондаренко.',
  },
  { id: 'p14', firstName: 'Андрій', lastName: 'Шевченко', sex: 'male', birth: '1988-09-02' },
  { id: 'p15', firstName: 'Софія', lastName: 'Шевченко', sex: 'female', birth: '1995-04-20' },
  { id: 'p16', firstName: 'Богдан', lastName: 'Ткаченко', sex: 'male', birth: '1993-08-11' },
  { id: 'p17', firstName: 'Олег', lastName: 'Коваленко', sex: 'male', birth: '1980-12-05' },
  { id: 'p18', firstName: 'Дмитро', lastName: 'Мельник', sex: 'male', birth: '1983-02-17' },
  { id: 'p19', firstName: 'Женя', lastName: 'Шевченко', sex: 'unknown', birth: '1984-10-09' },
  { id: 'p20', firstName: 'Марко', lastName: 'Шевченко', sex: 'male', birth: '1987-03-21' },
  { id: 'p21', firstName: 'Максим', lastName: 'Мельник', sex: 'male', birth: '2010-06-15' },
  { id: 'p22', firstName: 'Поліна', lastName: 'Мельник', sex: 'female', birth: '2013-01-30' },
  { id: 'p23', firstName: 'Оксана', lastName: 'Шевченко', sex: 'female', birth: '1998-07-07' },
  { id: 'p24', firstName: 'Віктор', lastName: 'Ткаченко', sex: 'male', birth: '1996-10-19' },
]

function makePerson(spec: SamplePersonSpec): Person {
  return {
    id: spec.id,
    firstName: spec.firstName,
    lastName: spec.lastName,
    sex: spec.sex,
    ...(spec.middleName !== undefined ? { middleName: spec.middleName } : {}),
    ...(spec.birthLastName !== undefined ? { birthLastName: spec.birthLastName } : {}),
    ...(spec.biography !== undefined ? { biography: spec.biography } : {}),
  }
}

function exact(value: string): GenealogyDate {
  return { qualifier: 'exact', value }
}

export const SAMPLE_PERSONS: readonly Person[] = personSpecs.map(makePerson)

export const SAMPLE_UNIONS: readonly Union[] = [
  { id: 'u1', type: 'marriage' },
  { id: 'u2', type: 'marriage' },
  { id: 'u3', type: 'marriage' },
  { id: 'u4', type: 'marriage' },
  { id: 'u5', type: 'marriage' },
  { id: 'u6', type: 'marriage' },
  { id: 'u7', type: 'marriage' },
  { id: 'u8', type: 'unknown' },
]

export const SAMPLE_UNION_MEMBERS: readonly UnionMember[] = [
  { unionId: 'u1', personId: 'p01' },
  { unionId: 'u1', personId: 'p02' },
  { unionId: 'u2', personId: 'p03' },
  { unionId: 'u2', personId: 'p04' },
  { unionId: 'u3', personId: 'p05' },
  { unionId: 'u3', personId: 'p07' },
  { unionId: 'u4', personId: 'p05' },
  { unionId: 'u4', personId: 'p09' },
  { unionId: 'u5', personId: 'p11' },
  { unionId: 'u5', personId: 'p12' },
  { unionId: 'u6', personId: 'p07' },
  { unionId: 'u6', personId: 'p10' },
  { unionId: 'u7', personId: 'p13' },
  { unionId: 'u7', personId: 'p18' },
  { unionId: 'u8', personId: 'p06' },
]

function biological(parentId: Id, childId: Id, unionId: Id): ParentLink {
  return { parentId, childId, type: 'biological', unionId }
}

function adopted(parentId: Id, childId: Id, unionId: Id): ParentLink {
  return { parentId, childId, type: 'adoption', unionId }
}

export const SAMPLE_PARENT_LINKS: readonly ParentLink[] = [
  biological('p01', 'p05', 'u1'),
  biological('p02', 'p05', 'u1'),
  biological('p01', 'p06', 'u1'),
  biological('p02', 'p06', 'u1'),
  biological('p03', 'p07', 'u2'),
  biological('p04', 'p07', 'u2'),
  biological('p03', 'p08', 'u2'),
  biological('p04', 'p08', 'u2'),
  biological('p05', 'p13', 'u3'),
  biological('p07', 'p13', 'u3'),
  biological('p05', 'p14', 'u3'),
  biological('p07', 'p14', 'u3'),
  biological('p05', 'p15', 'u4'),
  biological('p09', 'p15', 'u4'),
  biological('p05', 'p23', 'u4'),
  biological('p09', 'p23', 'u4'),
  adopted('p11', 'p13', 'u5'),
  adopted('p12', 'p13', 'u5'),
  biological('p11', 'p17', 'u5'),
  biological('p12', 'p17', 'u5'),
  biological('p07', 'p16', 'u6'),
  biological('p10', 'p16', 'u6'),
  biological('p07', 'p24', 'u6'),
  biological('p10', 'p24', 'u6'),
  biological('p13', 'p21', 'u7'),
  biological('p18', 'p21', 'u7'),
  biological('p13', 'p22', 'u7'),
  biological('p18', 'p22', 'u7'),
  biological('p06', 'p19', 'u8'),
  biological('p06', 'p20', 'u8'),
]

interface SampleUnionEventSpec {
  unionId: Id
  type: 'marriage' | 'divorce'
  date: string
}

const unionEventSpecs: readonly SampleUnionEventSpec[] = [
  { unionId: 'u1', type: 'marriage', date: '1952' },
  { unionId: 'u2', type: 'marriage', date: '1956-05' },
  { unionId: 'u3', type: 'marriage', date: '1982-09-18' },
  { unionId: 'u3', type: 'divorce', date: '1991-06-10' },
  { unionId: 'u4', type: 'marriage', date: '1992-02-14' },
  { unionId: 'u5', type: 'marriage', date: '1979-08-25' },
  { unionId: 'u6', type: 'marriage', date: '1992-04-11' },
  { unionId: 'u7', type: 'marriage', date: '2008-07-19' },
]

export const SAMPLE_EVENTS: readonly Event[] = [
  ...personSpecs.flatMap((spec): Event[] => {
    const events: Event[] = [
      {
        id: `birth-${spec.id}`,
        personId: spec.id,
        type: 'birth',
        date: exact(spec.birth),
        isPrimary: true,
      },
    ]
    if (spec.death !== undefined) {
      events.push({
        id: `death-${spec.id}`,
        personId: spec.id,
        type: 'death',
        date: exact(spec.death),
        isPrimary: true,
      })
    }
    return events
  }),
  ...unionEventSpecs.map((spec, index): Event => ({
    id: `union-${index + 1}`,
    unionId: spec.unionId,
    type: spec.type,
    date: exact(spec.date),
    isPrimary: true,
  })),
]

export async function seedSampleFamily(repository: Repository): Promise<void> {
  for (const person of SAMPLE_PERSONS) await repository.createPerson(person)
  for (const union of SAMPLE_UNIONS) await repository.createUnion(union)
  for (const member of SAMPLE_UNION_MEMBERS) {
    await repository.addUnionMember(member.unionId, member.personId)
  }
  for (const event of SAMPLE_EVENTS) await repository.createEvent(event)
  for (const link of SAMPLE_PARENT_LINKS) await repository.addParentLink(link)
}
