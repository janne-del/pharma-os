"use client";
import { forwardRef, useId } from "react";
import clsx from "clsx";

const base = "block rounded-lg border border-ink-200 bg-white px-3 text-sm text-ink-900 placeholder:text-ink-400 shadow-sm transition focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-600/20 disabled:bg-ink-50 disabled:text-ink-500";

export function Field({ label, error, hint, required, children, className, htmlFor }: { label?: React.ReactNode; error?: string | null; hint?: React.ReactNode; required?: boolean; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={clsx("space-y-1.5", className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-xs font-medium text-ink-700">
          {label}
          {required && <span className="text-red-600 ms-0.5">*</span>}
        </label>
      )}
      {children}
      {error ? <p className="text-xs text-red-600" role="alert">{error}</p> : hint ? <p className="text-xs text-ink-500">{hint}</p> : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input({ className, invalid, ...rest }, ref) {
  return <input ref={ref} className={clsx(base, !/(^|\s)w-/.test(className ?? "") && "w-full", "h-10", invalid && "border-red-400 focus:border-red-500 focus:ring-red-500/20", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={clsx(base, "w-full py-2 min-h-[80px]", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={clsx(base, !/(^|\s)w-/.test(className ?? "") && "w-full", "h-10 pe-8", className)} {...rest}>
      {children}
    </select>
  );
});

export function Checkbox({ label, className, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label?: React.ReactNode }) {
  const id = useId();
  return (
    <label htmlFor={rest.id ?? id} className={clsx("inline-flex items-center gap-2 text-sm text-ink-800 cursor-pointer select-none", className)}>
      <input id={rest.id ?? id} type="checkbox" className="h-4 w-4 rounded border-ink-300 text-brand-700 focus:ring-brand-600 accent-brand-700" {...rest} />
      {label}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={clsx("inline-flex items-center gap-3 text-sm text-ink-800 select-none", disabled ? "opacity-50" : "cursor-pointer")}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={clsx("relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600", checked ? "bg-brand-700" : "bg-ink-300")}>
        <span className={clsx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", checked ? "start-[18px]" : "start-0.5")} />
      </button>
      {label}
    </label>
  );
}

export function FormGrid({ children, cols = 2, className }: { children: React.ReactNode; cols?: 1 | 2 | 3 | 4; className?: string }) {
  return <div className={clsx("grid gap-4", { 1: "grid-cols-1", 2: "grid-cols-1 sm:grid-cols-2", 3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3", 4: "grid-cols-2 lg:grid-cols-4" }[cols], className)}>{children}</div>;
}
