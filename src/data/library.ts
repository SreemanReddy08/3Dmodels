import type { ModelSource } from "@/state/store";
import { config } from "@/config";

export interface LibraryItem { id: string; title: string; words: string[] }

export const LIBRARY: LibraryItem[] = [
  { id: "supercar", title: "Concept supercar", words: ["supercar", "sports car", "concept car", "hypercar", "fancy car"] },
  { id: "car", title: "Fastback EV", words: ["car", "sedan", "vehicle", "ev", "fastback"] },
  { id: "house", title: "Two-storey house", words: ["house", "home", "building", "villa"] },
  { id: "cabinet", title: "Walnut sideboard", words: ["cabinet", "sideboard", "furniture", "drawers", "dresser"] },
  { id: "laptop", title: "14-inch laptop", words: ["laptop", "computer", "notebook", "electronics"] },
  { id: "gearbox", title: "Two-stage gearbox", words: ["gearbox", "gears", "machine", "machinery", "reducer", "motor"] },
];

export const libraryModel = (id: string): ModelSource => {
  const item = LIBRARY.find((m) => m.id === id) ?? LIBRARY[0];
  return { id: item.id, title: item.title, origin: "library", url: `${config.assetBase}models/${item.id}${config.modelExt}`, lodUrl: `${config.assetBase}models/${item.id}.lod1${config.modelExt}` };
};
