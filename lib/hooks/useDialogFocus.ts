"use client";
import { useEffect, useRef, type RefObject } from 'react';
import { activateDialogFocus } from '../utils/dialogFocus';

export function useDialogFocus(open: boolean, ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (open && ref.current) return activateDialogFocus(ref.current, () => close.current());
  }, [open, ref]);
}
