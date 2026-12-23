"use client";

import { Plus } from "lucide-react";
import { useRef } from "react";
import { config } from "@/config";
import { LIBRARY, libraryModel } from "@/data/library";
import { importFile, openModel } from "@/state/controller";
import { useViewer } from "@/state/store";

export function Library({ row }: { row?: boolean }) {
  const current = useViewer((s) => s.source?.id);
  const input = useRef<HTMLInputElement>(null);
  return (
    <nav aria-label="Models" className={`pointer-events-auto flex gap-1.5 ${row ? "strip" : "panel flex-col p-1.5"}`}>
      {LIBRARY.map((m) => (
        <button key={m.id} type="button" title={m.title} aria-label={m.title} aria-current={current === m.id} onClick={() => openModel(libraryModel(m.id))}
          className={`h-14 w-[72px] shrink-0 overflow-hidden rounded-[10px] bg-fill transition-shadow ${current === m.id ? "shadow-[inset_0_0_0_2px_var(--accent)]" : "hover:bg-line"}`}>
          <img src={`${config.assetBase}thumbs/${m.id}.webp`} alt="" width={144} height={112} loading="lazy" className="pointer-events-none h-full w-full object-contain p-0.5" />
        </button>
      ))}
      <button type="button" onClick={() => input.current?.click()} className="flex h-14 w-[72px] shrink-0 flex-col items-center justify-center rounded-[10px] bg-fill text-[13px] text-ink hover:bg-line"><Plus size={18} />Import</button>
      <input ref={input} type="file" hidden accept=".glb,.gltf,model/gltf-binary" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = ""; }} />
    </nav>
  );
}
