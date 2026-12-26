import type { Container, Media, Snapshot } from './types';
import { signature } from './validation';

type Owner = { championId: number; skinId: number; role: 'audio' | 'events' };
type Fact = Record<string, unknown>;

export class Group {
  sources = new Set<Container>();
  units = new Set<string>();
  paths: Fact[] = [];
  events: Fact[] = [];
  bindings: Fact[] = [];
  fragments: Media[] = [];
  incomplete = false;

  attach(container: Container, role: Owner['role']) {
    if (this.sources.has(container)) return;
    this.sources.add(container);
    if (role === 'events') {
      this.events.push({ bankSha256: container.sha256 });
      this.bindings.push({ pathHash: container.pathHash, bankSha256: container.sha256 });
    }
    // HIRC 的错误不影响已独立核实的媒体记录。
    if (container.kind === 'unknown' || container.issues?.some((i) => i !== 'invalid-hirc'))
      this.incomplete = true;
    for (const row of container.media) {
      if (row.state === 'complete') continue;
      this.fragments.push(row);
      if (row.state !== 'preload') this.incomplete = true;
    }
  }
}

export function groupByOwner(s: Snapshot) {
  const groups = new Map<string, { owner: Owner; group: Group }>();
  const unresolved: Fact[] = [];
  const unassigned = new Set(s.containers);
  const targets = new Map<string, Container[]>();
  for (const item of s.containers) {
    const key = signature([item.archive, item.pathHash]);
    const bucket = targets.get(key) ?? [];
    bucket.push(item);
    targets.set(key, bucket);
  }
  for (const reference of s.references) {
    const {
      championId,
      skinId,
      role,
      archive,
      bin,
      declared,
      path,
      pathHash,
      category,
      eventsSha256,
      eventCount,
    } = reference;
    if (championId === null || skinId === null || role === null || reference.language !== s.scope.language) {
      unresolved.push({ reason: 'unknown-owner', reference });
      continue;
    }
    if (role !== 'audio' && role !== 'events') {
      unresolved.push({ reason: 'unknown-role', reference });
      continue;
    }

    const owner: Owner = { championId, skinId, role };
    const key = signature(owner);
    const group = groups.get(key)?.group ?? new Group();
    groups.set(key, { owner, group });
    group.paths.push({ archive, bin, declared, path, pathHash, category });
    if (eventsSha256) {
      group.bindings.push({ bin, declared, category, eventsSha256 });
      const unit = signature([bin, reference.unitSha256 ?? eventsSha256]);
      if (!group.units.has(unit)) group.events.push({ eventsSha256, eventCount });
      group.units.add(unit);
    }

    const match = targets.get(signature([archive, pathHash]));
    if (match?.length !== 1 || !['local', 'en_US'].includes(reference.match)) {
      group.incomplete = true;
      unresolved.push({ reason: 'unresolved-container', reference });
      continue;
    }
    group.attach(match[0], role);
    unassigned.delete(match[0]);
  }
  for (const { archive, pathHash, sha256 } of unassigned)
    unresolved.push({ reason: 'unassigned', archive, pathHash, sha256 });
  const partial = s.coverage.status !== 'ready' || !!s.issues.length || !!unresolved.length;
  return { groups, unresolved, partial };
}

export function catalog(s: Snapshot) {
  const facts: Fact[] = [];
  for (const { skins, ...champion } of s.champions) {
    facts.push(champion);
    const championId = champion.id;
    for (const { chromas, ...skin } of skins) {
      facts.push({ championId, ...skin });
      for (const chroma of chromas ?? []) facts.push({ championId, skinId: skin.id, ...chroma });
    }
  }
  return facts;
}

export function archives(s: Snapshot) {
  const facts: Fact[] = [];
  for (const { path, entries } of s.archives) {
    if (!entries.length) facts.push({ archive: path, empty: true });
    for (const entry of entries) facts.push({ archive: path, ...entry });
  }
  return facts;
}
