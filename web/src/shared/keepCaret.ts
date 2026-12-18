/** Puts the cursor back where it was after some of what was typed in a box was not accepted. */
export function keepCaret(input: HTMLInputElement, typed: string, accepted: string): void {
  const caret = input.selectionStart; // null for email boxes
  if (accepted === typed || caret === null) return;
  const position = Math.max(0, caret - (typed.length - accepted.length));
  requestAnimationFrame(() => input.setSelectionRange(position, position));
}
