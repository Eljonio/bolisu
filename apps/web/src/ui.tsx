import type { ReactNode } from "react";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Failure({ error }: { error: Error | null }) {
  return error ? (
    <p className="failure" role="alert">
      {error.message}
    </p>
  ) : null;
}

export function Arrow() {
  return (
    <svg className="arrow" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top">
        <a className="brand" href="/">
          <img src="/icon.svg" alt="" width="28" height="28" />
          Bolisu
        </a>
      </header>
      <main>{children}</main>
    </>
  );
}
