import { PiCheckCircleFill, PiLightningFill, PiQuestionFill } from 'react-icons/pi';
import { count } from './stay';

const FEW = 3;

/**
 * How many rooms of a category are free, on the edge between the photo and the text of its card: the
 * first thing in a card body with `p-5`. `free` is null when it is not known; `unknownText` then says what to do.
 */
export function FreeBadge({ free, unknownText = 'Ask if free' }: { free: number | null; unknownText?: string }) {
  const [Icon, text, color] =
    free == null
      ? [PiQuestionFill, unknownText, 'bg-amber-100 text-amber-900']
      : free <= FEW
        ? [PiLightningFill, `Only ${count(free, 'room')} left`, 'bg-[#c2410c] text-white']
        : [PiCheckCircleFill, `${free} rooms available`, 'bg-[#15803d] text-white'];
  return (
    <p className={`relative z-10 -mt-10 mb-3 flex min-h-10 w-fit max-w-full items-center gap-2 rounded-full px-4 text-base font-bold tabular-nums shadow-md ring-4 ring-[var(--surface)] ${color}`}>
      <Icon aria-hidden className="h-5 w-5 shrink-0" />
      {text}
    </p>
  );
}
