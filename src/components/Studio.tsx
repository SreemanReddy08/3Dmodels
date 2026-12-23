"use client";

import { ChevronDown, ChevronUp, Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { detectTier, QUALITY, webglSupport } from "@/core/PerformanceManager";
import { libraryModel } from "@/data/library";
import { MOODS } from "@/data/moods";
import { configureServices, importFile, openModel } from "@/state/controller";
import { useViewer } from "@/state/store";
import type { GenerationService, LanguageService } from "@/services/types";
import { ControlPanel, size, TABS, type Tab } from "./ControlPanel";
import { Library } from "./Library";
import { ModelViewer } from "./ModelViewer";
import { PromptBar } from "./PromptBar";
import { Toolbar } from "./Toolbar";

export interface StudioProps {
  services: { language: LanguageService; generation: GenerationService };
  initial?: string;
  /** Hand a finished file to the visitor. Left out where the host page can't download. */
  save?: ((name: string, data: ArrayBuffer) => void) | null;
}

export function Studio({ services, initial = "supercar", save }: StudioProps) {
  useState(() => configureServices(services)); // before the children's effects ask for them
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<"wait" | "yes" | "no">("wait");
  const [narrow, setNarrow] = useState(false);
  const [tab, setTab] = useState<Tab>("controls");
  const [sheet, setSheet] = useState(false);
  const [drop, setDrop] = useState(false);
  const dark = useViewer((s) => MOODS[s.mood].dark);

  useEffect(() => {
    if (!webglSupport()) return setReady("no");
    const tier = detectTier();
    useViewer.setState({ tier, dpr: Math.min(QUALITY[tier].dpr, devicePixelRatio || 1) });
    const mq = matchMedia("(max-width: 1099px)");
    const f = () => setNarrow(mq.matches);
    f();
    mq.addEventListener("change", f);
    if (!useViewer.getState().source) openModel(libraryModel(initial));
    setReady("yes");
    return () => mq.removeEventListener("change", f);
  }, [services, initial]);

  const inset = useMemo(() => (narrow ? { right: 0, bottom: sheet ? 420 : 230, top: 64 } : { right: 352, bottom: 150, top: 76 }), [narrow, sheet]);

  if (ready === "no") return <Fallback />;
  return (
    <div
      ref={root} data-dark={dark} className="fixed inset-0 overflow-hidden bg-[var(--page)] text-ink"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target || !e.relatedTarget) setDrop(false); }}
      onDrop={(e) => { e.preventDefault(); setDrop(false); const f = [...e.dataTransfer.files].find((x) => /\.(glb|gltf)$/i.test(x.name)) ?? e.dataTransfer.files[0]; if (f) void importFile(f); }}
    >
      <div className="absolute inset-0">{ready === "yes" && <ModelViewer inset={inset} />}</div>
      <LoadState />
      {narrow ? (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2 p-3"><Title save={save} compact /><Toolbar root={root} compact /></div>
          <div className="mx-auto flex w-full max-w-[720px] flex-col gap-2 p-2">
            {!sheet && <Library row />}
            <PromptBar />
            <aside className="panel pointer-events-auto flex flex-col px-3" aria-label="Model controls">
              <div className="flex items-center"><Tabs tab={tab} setTab={(t) => { setTab(t); setSheet(true); }} dim={!sheet} /><button type="button" aria-label={sheet ? "Close controls" : "Open controls"} aria-expanded={sheet} className="ml-auto grid h-12 w-11 place-items-center" onClick={() => setSheet(!sheet)}>{sheet ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button></div>
              {sheet && <div className="scroll max-h-[34vh] pb-3"><ControlPanel tab={tab} /></div>}
            </aside>
          </div>
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-0 grid grid-cols-[auto_minmax(0,1fr)_336px] gap-4 p-4">
          <div className="flex w-[84px] flex-col gap-3"><Title save={save} /><Library /></div>
          <div className="flex min-h-0 flex-col items-center justify-between"><div className="self-end xl:self-center"><Toolbar root={root} /></div><div className="w-full max-w-[680px]"><PromptBar /></div></div>
          <aside className="panel pointer-events-auto flex min-h-0 flex-col self-start overflow-hidden px-4 [max-height:calc(100vh-32px)]" aria-label="Model controls">
            <Tabs tab={tab} setTab={setTab} />
            <div className="scroll -mx-4 min-h-0 px-4 pb-2"><ControlPanel tab={tab} /></div>
          </aside>
        </div>
      )}
      <HoverLabel />
      {drop && <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-2xl border-2 border-dashed border-accent bg-panel/80 text-xl font-semibold">Drop a GLB or glTF file to open it</div>}
    </div>
  );
}

function Title({ save, compact }: { save?: StudioProps["save"]; compact?: boolean }) {
  const title = useViewer((s) => s.registry?.title ?? s.source?.title ?? "");
  const stats = useViewer((s) => s.registry?.stats);
  const credit = useViewer((s) => s.registry?.credit);
  const data = useViewer((s) => (s.source?.origin === "generated" ? s.source.data : undefined));
  return (
    <div className={`pointer-events-auto ${compact ? "panel min-w-0 px-3 py-2" : "panel w-max max-w-[340px] px-3.5 py-2.5"}`}>
      <h1 className={`font-bold leading-none [font-stretch:115%] ${compact ? "truncate text-lg" : "text-xl"}`}>{title}</h1>
      {stats && <p className="mt-1 whitespace-nowrap text-[13px] opacity-75">{size(stats.bytes)}{!compact && `, ${stats.triangles.toLocaleString("en")} triangles`}</p>}
      {credit && <details className="mt-1 max-w-[300px] text-[13px]"><summary className="cursor-pointer opacity-75">Credit</summary><a href={credit.url} target="_blank" rel="noreferrer" className="mt-1 block underline">{credit.text}</a></details>}
      {data && save && <button type="button" className="mt-2 flex h-9 items-center gap-2 rounded-lg bg-fill px-3 text-sm hover:bg-line" onClick={() => save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.glb`, data)}><Download size={16} />Save GLB</button>}
    </div>
  );
}

const Tabs = ({ tab, setTab, dim }: { tab: Tab; setTab: (t: Tab) => void; dim?: boolean }) => (
  <div role="tablist" className="flex shrink-0 gap-5">
    {TABS.map(([t, l]) => <button key={t} role="tab" type="button" aria-selected={tab === t && !dim} onClick={() => setTab(t)} className={`h-12 border-b-2 text-[15px] ${tab === t && !dim ? "border-ink font-semibold" : "border-transparent text-mute hover:text-ink"}`}>{l}</button>)}
  </div>
);

function LoadState() {
  const status = useViewer((s) => s.status);
  const progress = useViewer((s) => s.progress);
  const error = useViewer((s) => s.error);
  if (status === "loading") return <div role="progressbar" aria-label="Loading model" aria-valuenow={Math.round(progress * 100)} className="pointer-events-none absolute inset-x-0 top-0 h-1"><div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(8, progress * 100)}%` }} /></div>;
  if (status !== "error") return null;
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
      <div role="alert" className="panel pointer-events-auto max-w-sm p-5"><h2 className="font-semibold">The model didn't open</h2><p className="mt-1 text-sm text-mute">{error}</p><button type="button" className="mt-4 h-10 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent" onClick={() => { const s = useViewer.getState().source; openModel(s?.origin === "library" ? { ...s } : libraryModel("car")); }}>{useViewer.getState().source?.origin === "library" ? "Try again" : "Open a sample"}</button></div>
    </div>
  );
}

function HoverLabel() {
  const label = useViewer((s) => (s.hovered ? s.registry?.byId[s.hovered]?.label : null));
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: PointerEvent) => { if (el.current) el.current.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`; };
    addEventListener("pointermove", f, { passive: true });
    return () => removeEventListener("pointermove", f);
  }, []);
  return <div ref={el} aria-hidden className={`pointer-events-none fixed left-0 top-0 rounded-md bg-ink px-2 py-1 text-sm text-panel transition-opacity ${label ? "opacity-100" : "opacity-0"}`}>{label}</div>;
}

function Fallback() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[var(--page)] p-6 text-ink">
      <div className="panel max-w-md p-6"><img src="thumbs/car.webp" alt="Red electric fastback" className="w-full" /><h1 className="mt-3 text-xl font-bold">3D isn't available in this browser</h1><p className="mt-2 text-mute">The viewer needs WebGL 2. Turn on hardware acceleration in your browser settings, or open this page in a current version of Chrome, Edge, Firefox or Safari.</p></div>
    </main>
  );
}
