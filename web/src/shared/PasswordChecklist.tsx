import { PASSWORD_RULES } from './password';

/** The live checklist under a password box: each rule turns green with a tick once it is met. */
export function PasswordChecklist({ password, className = '' }: { password: string; className?: string }) {
  return (
    <ul className={`grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs ${className}`}>
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(password);
        return (
          <li key={r.label} className={ok ? 'text-green-600' : 'text-[var(--muted)]'}>
            {ok ? '✓' : '○'} {r.label}
          </li>
        );
      })}
    </ul>
  );
}
