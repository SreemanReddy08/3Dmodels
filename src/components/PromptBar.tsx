"use client";

import { ArrowUp, ImagePlus, Square, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { suggestions } from "@/core/CommandProcessor";
import { cancel, getServices, submit } from "@/state/controller";
import { useViewer } from "@/state/store";
import type { ProviderId, ProviderInfo } from "@/services/types";
import { Chip } from "./ui/controls";

/** One box for both jobs: ask for a model, or tell the current one what to do. */
export function PromptBar() {
  const [text, setText] = useState("");
  const [image, setImage] = useState<{ mime: string; base64: string; url: string } | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [provider, setProvider] = useState<ProviderId>();
  const registry = useViewer((s) => s.registry);
  const message = useViewer((s) => s.message);
  const busy = useViewer((s) => s.busy);
  const file = useRef<HTMLInputElement>(null);
  const log = useRef<string[]>([]);
  const at = useRef(0);

  useEffect(() => { let live = true; void getServices()?.generation.providers().then((p) => live && setProviders(p)); return () => { live = false; }; }, []);

  const send = (t: string) => {
    if (busy || (!t.trim() && !image)) return;
    if (t.trim()) { log.current.push(t); at.current = log.current.length; }
    setText("");
    setImage(null);
    void submit(t, { image: image ? { mime: image.mime, base64: image.base64 } : undefined, provider });
  };
  const attach = async (f?: File | null) => {
    if (!f || !/^image\/(png|jpe?g|webp)$/.test(f.type)) return;
    // Phone photos are far larger than any service needs.
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", 0.88);
    setImage({ mime: "image/jpeg", base64: url.split(",")[1], url });
  };
  const imageOk = providers.some((p) => p.image);
  const making = !!image || /^\s*(generate|create|design|make an?|build|draw)\b/i.test(text);

  return (
    <div className="panel pointer-events-auto w-full p-2" onPaste={(e) => imageOk && void attach([...e.clipboardData.files][0])}>
      <div role="status" className="px-2 text-sm">
        {busy ? (
          <div className="flex items-center gap-3 py-1.5"><span className="relative h-1 w-16 shrink-0 overflow-hidden rounded bg-line"><span className="absolute inset-y-0 left-0 w-1/3 rounded bg-accent [animation:sweep_1.3s_ease-in-out_infinite]" /></span><span className="min-w-0 flex-1 truncate">{busy}</span></div>
        ) : message ? <p className={`py-1.5 ${message.tone === "error" ? "font-medium" : ""}`}>{message.text}</p> : null}
      </div>
      {image && <div className="flex items-center gap-3 px-2 pb-2"><img src={image.url} alt="Reference" className="h-12 w-12 rounded-lg object-cover" /><span className="flex-1 text-sm text-mute">Make a model from this picture</span><button type="button" aria-label="Remove picture" className="grid h-10 w-10 place-items-center" onClick={() => setImage(null)}><X size={18} /></button></div>}
      <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        {imageOk && <><button type="button" aria-label="Add a reference picture" title="Add a reference picture" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-mute hover:bg-fill hover:text-ink" onClick={() => file.current?.click()}><ImagePlus size={20} /></button><input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} /></>}
        <input
          id="prompt" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" enterKeyHint="send" maxLength={500}
          aria-label="Ask for a model or give a command" placeholder={providers.length ? "Give a command, or “generate a desk fan”" : "Give a command, such as “open the door”"}
          className="h-11 min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-mute"
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            at.current = Math.max(0, Math.min(log.current.length, at.current + (e.key === "ArrowUp" ? -1 : 1)));
            setText(log.current[at.current] ?? "");
          }}
        />
        {making && providers.length > 1 && <select aria-label="Model style" value={provider ?? providers[0].id} onChange={(e) => setProvider(e.target.value as ProviderId)} className="h-10 max-w-32 rounded-lg bg-fill px-2 text-sm">{providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
        {busy ? <button type="button" aria-label="Stop" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-ink text-panel" onClick={cancel}><Square size={16} fill="currentColor" /></button>
          : <button type="submit" aria-label="Send" disabled={!text.trim() && !image} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-accent text-on-accent disabled:bg-fill disabled:text-mute"><ArrowUp size={20} /></button>}
      </form>
      {registry && !busy && !image && <div className="strip mt-1 flex gap-1.5 px-1 pb-1">{suggestions(registry).map((s) => <Chip key={s} onClick={() => send(s)}>{s}</Chip>)}</div>}
    </div>
  );
}
