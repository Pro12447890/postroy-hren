export const PAINTS = {
  moss: { name: 'Тихий мох', color: 0x44915c }, citrus: { name: 'Салат', color: 0xb8f35b },
  signal: { name: 'Аварийный оранж', color: 0xff6743 }, ice: { name: 'Северный лёд', color: 0x8dc9de },
  coal: { name: 'Уголь', color: 0x393e43 }, sand: { name: 'Песок', color: 0xe4c879 },
  plum: { name: 'Сливовый', color: 0xb78ae6 }, milk: { name: 'Пломбир', color: 0xece9dc },
};
export type PaintId = keyof typeof PAINTS;
export type XYZ = [number, number, number];
export const CATEGORIES = ['Каркас', 'Ходовая', 'Тяга', 'Полёт', 'Оснащение', 'Диковины'] as const;
type Category = typeof CATEGORIES[number];

// Origins are the default attachment points in the vehicle's own coordinate system.
function part(category: Category, name: string, mass: number, cost: number, origin: XYZ, thrust = 0) {
  return { category, name, mass, thrust, cost, origin };
}

export const PARTS = {
  body: part('Каркас', 'Фюзеляж «Примерно»', 44, 1250, [0, 0, 0]),
  hull: part('Каркас', 'Бронекорпус', 82, 1980, [0, 0, 0]),
  block: part('Каркас', 'Блок 2 × 2', 6, 90, [0, 0.5, 0]),
  beam: part('Каркас', 'Перфорированная балка', 9, 150, [0, 0, 0]),
  plate: part('Каркас', 'Платформа', 17, 230, [0, -0.5, 0]),
  hinge: part('Каркас', 'Поворотный шарнир', 5, 180, [0, 0.5, 0]),
  wedge: part('Каркас', 'Лобовой клин', 11, 295, [0, 0, -2]),
  cab: part('Каркас', 'Кабина с обзором', 15, 670, [0, 0.5, -0.5]),

  track: part('Ходовая', 'Гусеница для танка', 38, 1320, [1.5, -0.5, 0]),
  wheel: part('Ходовая', 'Колесо «Колесо»', 12, 310, [1, -0.5, 0]),
  tire: part('Ходовая', 'Вездеходная шина', 19, 610, [1.5, -0.5, -1]),
  caster: part('Ходовая', 'Ролик от тележки', 3, 65, [0.5, -0.5, -1]),
  ski: part('Ходовая', 'Посадочная лыжа', 8, 240, [1, -1, 0]),
  float: part('Ходовая', 'Поплавок', 10, 420, [1, -1, 0]),
  axle: part('Ходовая', 'Ведущая ось', 10, 360, [0, -0.5, 1]),
  leg: part('Ходовая', 'Опора лунного модуля', 8, 520, [1, -0.5, 0]),

  nozzle: part('Тяга', 'Сопло ракеты', 26, 2100, [0, 0, 2.5], 155),
  engine: part('Тяга', 'Реактивный «Вжух-4»', 31, 2900, [0, 0, 2], 94),
  propeller: part('Тяга', 'Пропеллер', 8, 850, [0, 0, -2.5], 52),
  booster: part('Тяга', 'Боковой ускоритель', 23, 1680, [1, 0, 0], 108),
  fan: part('Тяга', 'Кольцевой вентилятор', 14, 940, [0, 0, 2.5], 65),
  rotor: part('Тяга', 'Вертолётный винт', 22, 1840, [0, 1.5, 0], 165),
  ion: part('Тяга', 'Ионный двигатель', 20, 3600, [0, 0, 2.5], 132),
  motor: part('Тяга', 'Мотор от газонокосилки', 16, 370, [0, 0.5, 1], 24),

  wing: part('Полёт', 'Крылья «Ладно, полетит»', 18, 740, [0, 0, 0]),
  fin: part('Полёт', 'Киль-стабилизатор', 9, 540, [0, 0.5, 1.5]),
  canard: part('Полёт', 'Носовое оперение', 4, 235, [0, 0, -1.5]),
  delta: part('Полёт', 'Треугольное крыло', 21, 1030, [0, 0, 0.5]),
  spoiler: part('Полёт', 'Антикрыло', 7, 390, [0, 1, 1.5]),
  cone: part('Полёт', 'Обтекатель ракеты', 8, 390, [0, 0, -2.5]),
  rocket: part('Полёт', 'Ступень ракеты', 42, 1680, [0, 0, 0]),
  tailRotor: part('Полёт', 'Хвостовой винт', 5, 370, [0.5, 0.5, 2], 17),

  weapon: part('Оснащение', 'Картофельный порт', 21, 1680, [1, 0, -1.5]),
  cannon: part('Оснащение', 'Башня с пушкой', 39, 2500, [0, 1, 0]),
  radar: part('Оснащение', 'Спутниковая тарелка', 10, 650, [0, 1, 1]),
  antenna: part('Оснащение', 'Антенна «Алло?»', 2, 120, [0.5, 1, 1]),
  light: part('Оснащение', 'Прожектор', 6, 320, [0, 0.5, -1.5]),
  winch: part('Оснащение', 'Лебёдка', 13, 480, [0, 0, -2.5]),
  tank: part('Оснащение', 'Топливный бак', 20, 510, [1, 0, 1]),
  solar: part('Оснащение', 'Солнечная панель', 9, 730, [1.5, 1, 0]),

  fridge: part('Диковины', 'Холодильник «Бортовой»', 32, 510, [0, 1.5, 1]),
  tub: part('Диковины', 'Чугунная ванна', 49, 270, [0, 0.5, 0]),
  duck: part('Диковины', 'Утка-штурман', 1, 45, [0, 1, -1]),
  spring: part('Диковины', 'Очень злая пружина', 6, 95, [0, 1, 0]),
  siren: part('Диковины', 'Мигалка начальника', 2, 480, [0, 1.5, -0.5]),
  seat: part('Диковины', 'Кресло пилота', 11, 215, [0, 1, 0]),
  flag: part('Диковины', 'Флаг испытателя', 1, 50, [0, 1, 1.5]),
  crate: part('Диковины', 'Ящик «Не кантовать»', 12, 90, [0, 1, 1]),
};
export type BuildPartId = keyof typeof PARTS;
export const PART_IDS = Object.keys(PARTS) as BuildPartId[];
export const isPart = (value: unknown): value is BuildPartId => typeof value === 'string' && Object.hasOwn(PARTS, value);
export const isPaint = (value: unknown): value is PaintId => typeof value === 'string' && Object.hasOwn(PAINTS, value);
export const PRESETS = {
  plane: ['body', 'wing', 'engine', 'wheel', 'wheel', 'fin'],
  tank: ['hull', 'track', 'track', 'cannon', 'antenna', 'light'],
  rocket: ['rocket', 'cone', 'nozzle', 'booster', 'booster', 'canard'],
} as const satisfies Record<string, readonly BuildPartId[]>;
