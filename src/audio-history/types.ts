export type Channel = 'live' | 'pbe';
export type Scope = { language: string; aliases: string[] };
type Manifest = { id: string; build: string; sources: string[] };
export type Pair = {
  channel: Channel;
  patch: string;
  region: string;
  platform: 'windows';
  game: Manifest;
  lcu: Manifest;
};
export type Gap = Pick<Pair, 'channel' | 'region' | 'platform'> & {
  patch: string | null;
  side: 'game' | 'lcu' | 'both';
  reason: string;
  checkedAt: string;
  failures: unknown[];
};
type Facts = Record<string, unknown>;
type Coverage = {
  status: 'ready' | 'partial';
  catalog: Record<string, number>;
  media: Record<string, number>;
  issues: number;
};
type Identity = { rulesRevision: 1 | 2; pair: Pair; scope: Scope };
type Descriptor = { url: string; bytes: number; sha256: string; schemaVersion: 1; rulesRevision: 1 | 2 };
export type Entry = Identity & {
  verification: 'verified';
  stale: boolean;
  verifiedAt: string;
  discoveredAt: string;
  failures: unknown[];
  issues?: unknown[];
  error?: unknown;
} & (
    | { coverage: Coverage; snapshot: Descriptor }
    | { coverage: { status: 'pending' | 'unavailable' | 'failed' }; snapshot?: null }
  );
export type Directory = {
  schemaVersion: 1;
  revision: number;
  scope: Scope | null;
  live: Entry[];
  pbe: Entry | null;
  gaps: Gap[];
};
type CatalogItem = Facts & { id: number; contentId?: string };
type Skin = CatalogItem & { questParentId?: number; chromas?: CatalogItem[] };
type ArchiveEntry = {
  pathHash: string;
  checksum: string | null;
  length: number;
  storedLength: number;
  type: number;
  subchunks: number;
  duplicate: boolean;
};
export type Reference = {
  championId: number | null;
  skinId: number | null;
  role: 'audio' | 'events' | 'other' | null;
  archive: string | null;
  language: string;
  bin: string;
  declared: string;
  category: string;
  path: string | null;
  pathHash: string | null;
  match: string;
  eventCount: number | null;
  eventsSha256: string | null;
  unitSha256?: string | null;
};
export type Media = {
  id: string;
  length: number;
  sha256: string | null;
  state: 'complete' | 'preload' | 'unknown';
  declaredLength?: number;
};
export type Container = {
  archive: string;
  pathHash: string;
  kind: 'bnk' | 'wpk' | 'unknown';
  length: number;
  sha256: string | null;
  media: Media[];
  issues?: string[];
};
export type Snapshot = Identity & {
  schemaVersion: 1;
  coverage: Coverage;
  champions: (CatalogItem & { skins: Skin[] })[];
  archives: { path: string; alias: string; entries: ArchiveEntry[] }[];
  references: Reference[];
  containers: Container[];
  issues: Facts[];
};
