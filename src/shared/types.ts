// Bentuk data plan. Dipakai bersama oleh browser dan server.

export type PlanSource = 'contoh' | 'offline' | 'ai';
export type Provider = 'cloudflare' | 'sandbase' | 'astra';

export interface Subfeature {
  id: string;
  name: string;
  description: string;
}

export interface Feature {
  id: string;
  name: string;
  description: string;
  subfeatures?: Subfeature[];
}

export interface Task {
  id: string;
  title: string;
  /** ID fitur pemilik. */
  feature: string;
  /** Indeks fase di roadmap plan, atau di `phases` bila plan lama belum punya roadmap. */
  phase: number;
  /** Indeks di `statuses`. */
  status: number;
  subfeature?: string;
  /** Indeks di `priorities`. Kosong berarti Normal. */
  priority?: number;
  /** Apa yang dikerjakan dan batasnya. Kosong di plan lama. */
  description?: string;
  /** Kriteria selesai yang bisa diperiksa. Kosong berarti memakai kriteria umum. */
  acceptance?: string[];
  /** Indeks di `layers`. */
  layer?: number;
  /** Indeks di `sizes`. */
  size?: number;
  /** ID task yang harus selesai lebih dulu. */
  after?: string[];
}

/** Satu fase roadmap: hasil yang bisa dipakai, bukan jenis pekerjaan. */
export interface Phase {
  name: string;
  goal: string;
  /** Syarat untuk menutup fase ini. */
  exit: string[];
}

export interface SchemaColumn {
  name: string;
  type: string;
  required: boolean;
  key: string;
  /** Kosong atau `tabel.kolom`. */
  ref: string;
  note: string;
}

export interface SchemaTable {
  name: string;
  description: string;
  columns: SchemaColumn[];
  indexes: string[];
}

export interface StatusTransition {
  from: string;
  to: string;
  by: string;
  condition: string;
}

export interface StatusFlow {
  table: string;
  column: string;
  transitions: StatusTransition[];
}

export interface DataSchema {
  note?: string;
  tables: SchemaTable[];
  statuses: StatusFlow[];
}

/** Tujuh bagian PRD, urutannya mengikuti `sections`. */
export type Prd = [string, string, string, string, string, string, string];

export interface Plan {
  title: string;
  summary: string;
  source: PlanSource;
  provider?: Provider;
  version: number;
  prdSchema?: number;
  pages: string[];
  prd: Prd;
  features: Feature[];
  tasks: Task[];
  roadmap?: Phase[];
  schema?: DataSchema;
}

export interface Message {
  role: 'assistant' | 'user';
  text: string;
}

export interface Project {
  id: string;
  title: string;
  idea: string;
  answers: string;
  plan: Plan | null;
  messages: Message[];
  scope?: string[];
}

export type ReadyProject = Project & {plan: Plan};
