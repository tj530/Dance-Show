// Small text helpers shared by the owner and staff costume screens.

export const TIGHTS_COLORS = [['tan', 'Tan'], ['pink', 'Pink']];
export const TIGHTS_STYLES = [['footed', 'Footed'], ['convertible', 'Convertible']];

/** "Tights: Tan, Convertible" / "No tights" / '' when not answered yet. */
export function tightsText(c) {
  if (!c || !c.tightsNeeded) return '';
  if (c.tightsNeeded === 'no') return 'No tights';
  const color = TIGHTS_COLORS.find(([k]) => k === c.tightsColor)?.[1];
  const style = TIGHTS_STYLES.find(([k]) => k === c.tightsStyle)?.[1];
  return `Tights: ${[color, style].filter(Boolean).join(', ') || 'yes'}`;
}

/** Turn a Firebase error into a sentence a person can act on. */
export function friendly(err) {
  const code = err?.code || '';
  if (code.includes('permission-denied')) return "You don't have permission to do that. Ask the studio owner to check which classes you're assigned to.";
  if (code.includes('unavailable')) return 'Could not reach the server. Check your internet connection and try again.';
  return err?.message || String(err);
}
