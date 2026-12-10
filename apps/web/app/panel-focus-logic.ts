/**
 * When the desktop panel folds back into the orb. Only when the player leaves it with
 * Alt+Tab (or Win+Tab): a click on Wakfu or elsewhere keeps it open, to compare side by side.
 * The Alt/Win press is seen by the panel itself before it loses focus.
 */
export function blurCollapses({ switchKeyHeld, stillFocused, filePicker }: { switchKeyHeld: boolean; stillFocused: boolean; filePicker: boolean }): boolean {
  return switchKeyHeld && !stillFocused && !filePicker;
}

/** Keys that start a window switch: Alt (Alt+Tab) and the Windows key (Win+Tab). */
export const isSwitchKey = (key: string) => key === 'Alt' || key === 'Meta' || key === 'OS';
