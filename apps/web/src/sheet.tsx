import { type ReactNode, useEffect, useId, useRef } from "react";
import { IconClose } from "./icons.tsx";

/**
 * A panel that slides up from the bottom on a phone and sits in the middle on a wide screen.
 * The native dialog keeps focus inside, and Escape or the back gesture closes it.
 * Its content is built only while it is open, so every opening starts clean.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Closing from code also fires "close". Only a person closing it should reach onClose,
  // otherwise moving from one sheet to the next would close the next one too.
  const wanted = useRef(open);
  wanted.current = open;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a native dialog
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      onClose={() => {
        if (wanted.current) onClose();
      }}
      onClick={(event) => {
        // A tap on the dimmed area outside the panel lands on the dialog itself.
        if (event.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet-body">
          <header className="sheet-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-button" aria-label="Закрыть" onClick={onClose}>
              <IconClose />
            </button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
