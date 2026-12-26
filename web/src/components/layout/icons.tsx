import type { IconType } from 'react-icons';
import {
  PiCalendarPlusLight,
  PiHeartLight,
  PiArrowsClockwiseLight,
  PiBellLight,
  PiBuildingOfficeLight,
  PiBuildingsLight,
  PiCalendarBlankLight,
  PiCaretDownLight,
  PiCaretLeftLight,
  PiChartLineUpLight,
  PiCreditCardLight,
  PiDotsThreeVerticalLight,
  PiGearSixLight,
  PiLifebuoyLight,
  PiListLight,
  PiLockLight,
  PiMagnifyingGlassLight,
  PiPlugsConnectedLight,
  PiPulseLight,
  PiShieldCheckLight,
  PiUsersThreeLight,
  PiTicketLight,
  PiHandCoinsLight,
  PiSignOutLight,
  PiSquaresFourLight,
  PiTagLight,
  PiUserLight,
} from 'react-icons/pi';

/*
 * The portal's icon set: Phosphor icons (react-icons/pi) in their Light weight — fine, even
 * strokes that keep the text in front. Pages use them by name (`Icons.bookings`), so swapping
 * an icon or the whole set happens here only. They take the surrounding text colour.
 */
type IconProps = { className?: string };

const base = 'h-5 w-5';

function icon(Component: IconType) {
  return function PortalIcon({ className }: IconProps) {
    return <Component className={className ?? base} aria-hidden="true" />;
  };
}

export const Icons = {
  dashboard: icon(PiSquaresFourLight),
  resorts: icon(PiBuildingsLight),
  bookings: icon(PiCalendarBlankLight),
  quickBooking: icon(PiCalendarPlusLight),
  agencies: icon(PiBuildingOfficeLight),
  agents: icon(PiUserLight),
  users: icon(PiUsersThreeLight),
  ticket: icon(PiTicketLight),
  incentive: icon(PiHandCoinsLight),
  finance: icon(PiCreditCardLight),
  reports: icon(PiChartLineUpLight),
  settings: icon(PiGearSixLight),
  search: icon(PiMagnifyingGlassLight),
  menu: icon(PiListLight),
  chevronLeft: icon(PiCaretLeftLight),
  chevronDown: icon(PiCaretDownLight),
  bell: icon(PiBellLight),
  pricing: icon(PiTagLight),
  shield: icon(PiShieldCheckLight),
  sync: icon(PiArrowsClockwiseLight),
  integrations: icon(PiPlugsConnectedLight),
  activity: icon(PiPulseLight),
  lock: icon(PiLockLight),
  support: icon(PiLifebuoyLight),
  logout: icon(PiSignOutLight),
  dots: icon(PiDotsThreeVerticalLight),
  heart: icon(PiHeartLight),
};

export type IconName = keyof typeof Icons;
