import { useState } from 'react';
import * as pricingApi from '../../api/pricing.api';
import type { RoomFacts } from '../../types/booking';
import { roomName } from '../../shared/stay';
import { FormModal } from './AddRoomModals';

const VIEWS = ['Valley view', 'Mountain view', 'Tea garden view', 'Garden view', 'Forest view', 'River view', 'Pool view', '180° view', '90° view'];

type Answers = Record<'ac' | 'view' | 'pets', string>;
const yesNo = (value: boolean | undefined) => (value === undefined ? '' : value ? 'yes' : 'no');
const answersOf = ({ ac, view, pets }: RoomFacts): Answers => ({ ac: yesNo(ac), view: view ?? '', pets: yesNo(pets) });
const fromYesNo = (answer: string) => (answer === '' ? null : answer === 'yes');

/** AC, view and pets of every room in a category. Only what is changed is saved. */
export function RoomFactsModal({ name, units, onClose }: { name: string; units: (RoomFacts & { key: string; code: string })[]; onClose: () => void }) {
  // As it was when the window opened: the page behind it may be refreshed meanwhile.
  const [before] = useState(() => units.map((u) => ({ key: u.key, code: u.code, answers: answersOf(u) })));
  const [rows, setRows] = useState(before);
  const questions: { name: keyof Answers; label: string; options: [value: string, label: string][] }[] = [
    { name: 'ac', label: 'AC', options: [['yes', 'AC'], ['no', 'Non-AC']] },
    { name: 'view', label: 'View', options: [...new Set([...VIEWS, ...before.flatMap((r) => r.answers.view || [])])].map((v) => [v, v]) },
    { name: 'pets', label: 'Pets', options: [['yes', 'Pets OK'], ['no', 'No pets']] },
  ];

  const save = (): string | Promise<void> => {
    const changed = rows.flatMap(({ key, answers }, i) => {
      const was = before[i].answers;
      const room = {
        key,
        ...(answers.ac !== was.ac && { ac: fromYesNo(answers.ac) }),
        ...(answers.view !== was.view && { view: answers.view || null }),
        ...(answers.pets !== was.pets && { pets: fromYesNo(answers.pets) }),
      };
      return Object.keys(room).length > 1 ? [room] : [];
    });
    return changed.length === 0 ? 'Nothing is changed yet.' : pricingApi.setRoomFacts(changed);
  };

  const selectClass = 'h-11 w-full min-w-0 rounded-xl border border-[var(--field-border)] bg-[var(--surface)] px-2 text-sm text-[var(--ink)]';
  const rowClass = 'grid grid-cols-3 items-center gap-2 sm:grid-cols-[7rem_1fr_1fr_1fr]';
  return (
    <FormModal title={`AC, view and pets: ${name}`} action="Save" done="Room details saved" wide onClose={onClose} onSave={save}>
      <div className={`${rowClass} rounded-2xl bg-[var(--inner)] p-3`}>
        <p className="col-span-3 text-sm font-bold text-[var(--ink)] sm:col-span-1">All rooms</p>
        {questions.map((q) => (
          <select key={q.name} aria-label={`${q.label}, all rooms`} value="" onChange={(e) => setRows(rows.map((r) => ({ ...r, answers: { ...r.answers, [q.name]: e.target.value } })))} className={selectClass}>
            <option value="" disabled>{q.label}</option>
            {q.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        ))}
      </div>
      <ul className="space-y-3 px-3">
        {rows.map((row) => (
          <li key={row.key} className={rowClass}>
            <p className="col-span-3 text-sm font-bold text-[var(--ink)] sm:col-span-1">{roomName(row.code)}</p>
            {questions.map((q) => (
              <select key={q.name} aria-label={`${q.label}, ${roomName(row.code)}`} value={row.answers[q.name]} onChange={(e) => setRows(rows.map((r) => (r === row ? { ...r, answers: { ...r.answers, [q.name]: e.target.value } } : r)))} className={selectClass}>
                <option value="">{q.label}?</option>
                {q.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            ))}
          </li>
        ))}
      </ul>
      <p className="text-sm text-[var(--muted)]">Agencies and agents see this too. The Google Sheet is not changed.</p>
    </FormModal>
  );
}
