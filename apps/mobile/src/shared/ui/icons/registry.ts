import type { FC } from 'react';
import type { SvgProps } from 'react-native-svg';
import AlertCircleSvg from '../../assets/icons/alert-circle.svg';
import BackSvg from '../../assets/icons/back.svg';
import BadgeSvg from '../../assets/icons/badge.svg';
import BellOffSvg from '../../assets/icons/bell-off.svg';
import BellSvg from '../../assets/icons/bell.svg';
import CalendarSvg from '../../assets/icons/calendar.svg';
import CameraSvg from '../../assets/icons/camera.svg';
import CheckSvg from '../../assets/icons/check.svg';
import ChevronRightSvg from '../../assets/icons/chevron-right.svg';
import ClockSvg from '../../assets/icons/clock.svg';
import CloseSvg from '../../assets/icons/close.svg';
import DishPlaceholderSvg from '../../assets/icons/dish-placeholder.svg';
import DownloadSvg from '../../assets/icons/download.svg';
import HalfCircleSvg from '../../assets/icons/half-circle.svg';
import HeartSvg from '../../assets/icons/heart.svg';
import InfoSvg from '../../assets/icons/info.svg';
import LockSvg from '../../assets/icons/lock.svg';
import MailSvg from '../../assets/icons/mail.svg';
import MinusSvg from '../../assets/icons/minus.svg';
import OfflineSvg from '../../assets/icons/offline.svg';
import PencilSvg from '../../assets/icons/pencil.svg';
import PersonSvg from '../../assets/icons/person.svg';
import PlusSvg from '../../assets/icons/plus.svg';
import QuestionSvg from '../../assets/icons/question.svg';
import RetrySvg from '../../assets/icons/retry.svg';
import SearchSvg from '../../assets/icons/search.svg';
import SparkleSvg from '../../assets/icons/sparkle.svg';
import StarSvg from '../../assets/icons/star.svg';
import SwapSvg from '../../assets/icons/swap.svg';
import TabCollectionSvg from '../../assets/icons/tab-collection.svg';
import TabDiscoverSvg from '../../assets/icons/tab-discover.svg';
import TabKitchenSvg from '../../assets/icons/tab-kitchen.svg';
import TabProfileSvg from '../../assets/icons/tab-profile.svg';
import UnlockSvg from '../../assets/icons/unlock.svg';
import WarningSvg from '../../assets/icons/warning.svg';

// Adding an icon = drop a 24×24 `currentColor` SVG in shared/assets/icons and register it here.
export const ICONS = {
  'alert-circle': AlertCircleSvg,
  back: BackSvg,
  badge: BadgeSvg,
  bell: BellSvg,
  'bell-off': BellOffSvg,
  calendar: CalendarSvg,
  camera: CameraSvg,
  check: CheckSvg,
  'chevron-right': ChevronRightSvg,
  clock: ClockSvg,
  close: CloseSvg,
  'dish-placeholder': DishPlaceholderSvg,
  download: DownloadSvg,
  'half-circle': HalfCircleSvg,
  heart: HeartSvg,
  info: InfoSvg,
  lock: LockSvg,
  mail: MailSvg,
  minus: MinusSvg,
  offline: OfflineSvg,
  pencil: PencilSvg,
  person: PersonSvg,
  plus: PlusSvg,
  question: QuestionSvg,
  retry: RetrySvg,
  search: SearchSvg,
  sparkle: SparkleSvg,
  star: StarSvg,
  swap: SwapSvg,
  'tab-collection': TabCollectionSvg,
  'tab-discover': TabDiscoverSvg,
  'tab-kitchen': TabKitchenSvg,
  'tab-profile': TabProfileSvg,
  unlock: UnlockSvg,
  warning: WarningSvg,
} as const satisfies Record<string, FC<SvgProps>>;

export type IconName = keyof typeof ICONS;
