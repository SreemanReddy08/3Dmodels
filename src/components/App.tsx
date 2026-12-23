"use client";

import dynamic from "next/dynamic";
import { apiGeneration, apiLanguage } from "@/services/api";

// Three.js is heavy: keep it out of the first paint and off the server.
const Studio = dynamic(() => import("./Studio").then((m) => m.Studio), { ssr: false, loading: () => <div className="grid h-dvh place-items-center text-mute">Loading the viewer</div> });
const services = { language: apiLanguage, generation: apiGeneration };

function save(name: string, data: ArrayBuffer) {
  const url = URL.createObjectURL(new Blob([data], { type: "model/gltf-binary" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const App = ({ initial }: { initial?: string }) => <Studio services={services} initial={initial} save={save} />;
