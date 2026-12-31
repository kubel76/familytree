export const uk = {
  appTitle: 'Генеалогічне дерево',
  loading: 'Завантаження…',
  loadFailed: 'Не вдалося завантажити дані',
  databaseOpenError: 'Не вдалося відкрити базу даних',
  emptyFamily: 'База даних порожня. Додайте осіб, щоб побачити дерево.',
  focusLabel: 'Фокусна особа',
  ancestors: 'Предки',
  descendants: 'Нащадки',
  decrease: 'Зменшити',
  increase: 'Збільшити',
  treeRegion: 'Дерево родини',
  notShownByLibrary: 'Бібліотека не показала осіб:',
  makeFocus: 'зробити фокусною особою',
  cardRegion: 'Картка особи',
  cardTitle: 'Картка особи',
  collapseCard: 'Згорнути картку',
  expandCard: 'Розгорнути картку',
  birthLastName: 'Прізвище при народженні',
  sex: 'Стать',
  years: 'Роки',
  birth: 'Народження',
  death: 'Смерть',
  biography: 'Біографія',
  parents: 'Батьки',
  noParents: 'Немає записаних батьків',
  unions: 'Союзи',
  noUnions: 'Немає записаних союзів',
  partner: 'Партнер',
  children: 'Діти',
  noChildren: 'Немає записаних дітей',
} as const

export const devUk = import.meta.env.DEV
  ? ({
      seedSampleFamily: 'Заповнити тестовою родиною (для розробки)',
      seedFailed: 'Не вдалося заповнити тестову родину',
    } as const)
  : null
