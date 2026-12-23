import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="relative -my-2 h-10 w-11 shrink-0">
      <span className={`absolute inset-x-0.5 top-2 h-6 rounded-full transition-colors ${on ? "bg-accent" : "bg-line"}`} />
      <span className={`absolute top-2.5 h-5 w-5 rounded-full bg-panel shadow transition-[left] ${on ? "left-[21px]" : "left-1"}`} />
    </button>
  );
}

export function Range({ value, min = 0, max = 1, step = 0.01, onChange, label, text }: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; label: string; text?: string }) {
  return <input type="range" className="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={value} style={{ ["--p" as string]: `${((value - min) / (max - min)) * 100}%` }} onChange={(e) => onChange(Number(e.target.value))} />;
}

export function Chip({ active, className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return <button type="button" aria-pressed={active} {...p} className={`h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm transition-colors ${active ? "bg-ink text-panel" : "bg-fill text-ink hover:bg-line"} ${className}`} />;
}

export function IconButton({ label, active, children, className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} {...p} className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg transition-colors ${active ? "bg-ink text-panel" : "text-ink hover:bg-fill"} ${className}`}>{children}</button>;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line py-4 first:border-t-0">
      <div className="mb-1.5 flex min-h-8 items-center justify-between gap-2"><h3 className="text-[15px] font-semibold">{title}</h3>{action}</div>
      {children}
    </section>
  );
}
export const TextButton = ({ className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={`-mr-2 h-8 rounded-md px-2 text-sm font-medium text-accent hover:bg-fill ${className}`} />;
