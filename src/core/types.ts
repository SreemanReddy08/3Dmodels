import type { AnimationClip, Object3D } from "three";

/** The metadata contract stored in glTF `extras.component`. See docs/COMPONENT_SPEC.md. */
export interface ComponentMeta {
  kind: string;
  label?: string;
  tags?: string[];
  group?: string;
  joint?: { type: JointType; axis: Vec3; min?: number; max?: number };
  light?: { color: string; emissive: number; lamp?: LampMeta };
  /** Restrict the emissive switch to one material when the node has several. */
  material?: string;
  useMap?: boolean;
  on?: boolean;
  blink?: number;
  rpm?: number;
  /** Initial joint value in joint units (degrees or metres). */
  rest?: number;
  clip?: string;
  drivenBy?: { node: string; ratio: number; axis?: Vec3 };
  follows?: { node: string; gap: number };
  internal?: boolean;
  access?: boolean;
  lift?: boolean;
  assembly?: boolean;
  order?: number;
  index?: number;
  hidden?: boolean;
}

export type Vec3 = [number, number, number];
export type JointType = "hinge" | "slide" | "spin";

export interface LampMeta {
  type: "spot" | "point";
  intensity: number;
  distance: number;
  angle?: number;
  penumbra?: number;
  dir?: Vec3;
  offset?: Vec3;
  color?: string;
}

export interface ModelMeta {
  /** Attribution the licence asks for. Shown under the title. */
  credit?: { text: string; url: string };
  title?: string;
  category?: string;
  front?: Vec3;
  views?: Record<string, { position: Vec3; target: Vec3; inside?: boolean }>;
}

export type Capability = "joint" | "spin" | "light" | "visibility" | "color";

/** Where the evidence for an interaction came from. Nothing is offered without one of these. */
export type Evidence = "metadata" | "geometry" | "punctual-light" | "none";

/** Serialisable description of one interactive part. */
export interface Component {
  id: string;
  label: string;
  kind: string;
  group: string;
  tags: string[];
  parent: string | null;
  capabilities: Capability[];
  evidence: Evidence;
  joint?: { type: "hinge" | "slide"; min: number; max: number; rest: number };
  rpm?: number;
  light?: { color: string; blink?: number };
  clip?: string;
  materials: string[];
  internal: boolean;
  access: boolean;
  assembly: boolean;
  order?: number;
  index?: number;
}

export interface MaterialInfo {
  name: string;
  label: string;
  color: string;
  roughness: number;
  metalness: number;
}

export interface Registry {
  credit?: { text: string; url: string };
  title: string;
  category: string;
  components: Component[];
  byId: Record<string, Component>;
  materials: MaterialInfo[];
  clips: { name: string; duration: number }[];
  views: string[];
  stats: { triangles: number; meshes: number; bytes: number };
}

/** Live scene handles that never enter React state. */
export interface PartHandle {
  id: string;
  node: Object3D;
  meta: ComponentMeta;
  pivot: Vec3;
}

export interface InspectedModel {
  registry: Registry;
  handles: Map<string, PartHandle>;
  meta: ModelMeta;
  clips: AnimationClip[];
}

export interface PartState {
  /** 0..1 between joint min and max. */
  value: number;
  spinning: boolean;
  speed: number;
  on: boolean;
  level: number;
  /** Light colour override. */
  color: string | null;
  /** Paint override for this part alone. */
  tint: string | null;
  visible: boolean;
  ghost: boolean;
}

export type Mood = "studio" | "daylight" | "dusk" | "night";

/** The complete action vocabulary. UI, parser and language model all speak it. */
export type Action =
  | { type: "joint"; targets: string[]; value: number }
  | { type: "spin"; targets: string[]; on: boolean; speed?: number }
  | { type: "light"; targets: string[]; on: boolean; color?: string; level?: number }
  | { type: "color"; materials?: string[]; targets?: string[]; color: string }
  | { type: "finish"; material: string; roughness?: number; metalness?: number }
  | { type: "visible"; targets: string[]; visible: boolean }
  | { type: "isolate"; targets: string[] }
  | { type: "floor"; order: number | null }
  | { type: "explode"; value: number }
  | { type: "xray"; on: boolean }
  | { type: "internals"; on: boolean }
  | { type: "clip"; name: string; play: boolean; speed?: number }
  | { type: "view"; name: string }
  | { type: "focus"; targets: string[] }
  | { type: "select"; target: string | null }
  | { type: "turntable"; degrees?: number; on?: boolean }
  | { type: "zoom"; factor: number }
  | { type: "mood"; mood: Mood }
  | { type: "reset" };
