/** Owns keyboard focus only while this is the topmost visible modal. No styling. */
export function activateDialogFocus(dialog: HTMLElement, onClose: () => void) {
  const doc = dialog.ownerDocument;
  const previous = doc.activeElement as HTMLElement | null;
  const visible = (node: HTMLElement) => node.getClientRects().length > 0 &&
    !node.closest('[hidden], [inert], [aria-hidden="true"]');
  const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]',
  )).filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && visible(node));
  const isTop = () => Array.from(doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))
    .filter(visible).at(-1) === dialog;
  const focusFirst = () => (controls()[0] ?? dialog).focus();
  const onFocus = (event: FocusEvent) => {
    if (isTop() && !dialog.contains(event.target as Node)) focusFirst();
  };
  const onKey = (event: KeyboardEvent) => {
    if (!isTop()) return;
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); onClose(); return;
    }
    if (event.key !== 'Tab') return;
    const items = controls();
    const first = items[0], last = items.at(-1);
    if (!first || !dialog.contains(doc.activeElement) || doc.activeElement === dialog ||
      (event.shiftKey ? doc.activeElement === first : doc.activeElement === last)) {
      event.preventDefault(); (event.shiftKey ? last ?? dialog : first ?? dialog).focus();
    }
  };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('focusin', onFocus, true);
  focusFirst();
  return () => {
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('focusin', onFocus, true);
    if (previous?.isConnected) previous.focus();
  };
}
