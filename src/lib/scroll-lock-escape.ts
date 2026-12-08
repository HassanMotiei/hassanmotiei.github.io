/**
 * The full-day viewer is a modal Radix dialog. Its scroll lock (react-remove-scroll) cancels wheel/touch scrolling for
 * everything outside the dialog node, and the floating player/recorder live outside it so audio survives closing the viewer.
 * Stopping wheel/touchmove at the floating panel keeps them from reaching the document-level lock, so native scrolling works.
 * Use as a callback ref: <div ref={escapeScrollLock}>.
 */
export function escapeScrollLock(el: HTMLElement | null) {
  if (!el) return;
  const stop = (event: Event) => event.stopPropagation();
  el.addEventListener("wheel", stop, { passive: true });
  el.addEventListener("touchmove", stop, { passive: true });
  return () => {
    el.removeEventListener("wheel", stop);
    el.removeEventListener("touchmove", stop);
  };
}
