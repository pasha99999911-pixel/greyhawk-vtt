import type { AppTab } from '@greyhawk/shared';
import {
  BookMarked,
  BookOpen,
  Calendar,
  Compass,
  Dices,
  Flame,
  Map,
  ScrollText,
  Swords,
  UserCog,
  Users,
  type LucideIcon
} from 'lucide-react';

export interface TabDefinition {
  id: AppTab;
  title: string;
  shortTitle: string;
  description: string;
  icon: LucideIcon;
}

export const APP_TABS: TabDefinition[] = [
  {
    id: 'combat',
    title: 'Трекер боя',
    shortTitle: 'Бой',
    description: 'Инициатива, ХП, состояния, орды и синхронный ход боя для Мастера.',
    icon: Swords
  },
  {
    id: 'plot',
    title: 'Сюжет и Сессии',
    shortTitle: 'Сюжет',
    description: 'Планировщик сессий, сцен, улик, энкаунтеров и квестовых веток Мастера.',
    icon: BookMarked
  },
  {
    id: 'map',
    title: 'Карта Оэрта',
    shortTitle: 'Карта',
    description: 'Интерактивный атлас Фланаэсса, метки, регионы и расчёт маршрутов.',
    icon: Map
  },
  {
    id: 'lore',
    title: 'Лор и Хроника',
    shortTitle: 'Лор',
    description: 'Энциклопедия Оэрта, 24 божества, магазины и вики-связи.',
    icon: BookOpen
  },
  {
    id: 'mechanics',
    title: 'Бестиарий и Гримуар',
    shortTitle: 'Справочник',
    description: 'Монстры, 1275+ заклинаний с печатью карточек и 233+ черты.',
    icon: Flame
  },
  {
    id: 'party',
    title: 'Портал Партии',
    shortTitle: 'Партия',
    description: 'Казна отряда, общий рюкзак, хроника и заметки Мастера.',
    icon: Users
  },
  {
    id: 'calendar',
    title: 'Календарь и Погода',
    shortTitle: 'Календарь',
    description: 'Летоисчисление 591 ОЛ, фазы Луны и Селены, генератор погоды.',
    icon: Calendar
  },
  {
    id: 'dice',
    title: 'Броски кубов',
    shortTitle: 'Кубы',
    description: 'Живой журнал бросков партии по WebSocket и быстрые формулы.',
    icon: Dices
  },
  {
    id: 'sheet',
    title: 'Лист персонажа',
    shortTitle: 'Лист',
    description: 'Интерактивный лист D&D 5e 2014/2024 и печать классического A4.',
    icon: ScrollText
  },
  {
    id: 'accounts',
    title: 'Аккаунты и Права',
    shortTitle: 'Аккаунты',
    description: 'Управление игроками, правами вкладок и режим «глазами игрока».',
    icon: UserCog
  }
];

export const HUB_TAB_ICON = Compass;
