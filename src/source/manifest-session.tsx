import { openedManifests as opened, type CheckedManifest, type Source } from '../shared/game-source';
import { gameVersion, manifestKey, type ManifestIdentity, type ManifestRow } from '../shared/manifests';
import { RequestFailure } from '../shared/http';
import type { ReactNode } from 'react';
import type { RecentManifest } from './recent-source';
import type { Preselection } from '../../contract/v1';

export { opened };
export type SourceProps = {
  source: Source | null;
  attach: (source: Source) => void | Promise<void>;
  storage?: {
    field: (busy: boolean) => ReactNode;
    invalid: boolean;
    save: (signal: AbortSignal) => Promise<void>;
  };
};
export type EntryProps = SourceProps & {
  managed?: boolean;
  existing?: CheckedManifest;
  initialKey?: string;
  resume?: RecentManifest;
  startup?: Preselection;
  cancelRestore?: () => void;
};

export function expired(reason: unknown) {
  const issue = reason instanceof RequestFailure ? reason.record : reason;
  return !!issue && typeof issue === 'object' && 'error_code' in issue && issue.error_code === 'expired';
}

export function withManifest(source: Source, entry: CheckedManifest): Source {
  const manifest = { ...entry, locale: source.locale, locales: source.locales };
  const version = gameVersion(entry.version);
  const label = version ? source.label.replace(entry.version, version) : source.label;
  return { ...source, label, manifest };
}

export function ManifestIds({ entry }: { entry: ManifestIdentity }) {
  return (
    <span className="manifest-ids">
      <span>
        GAME <code title={entry.manifest_id}>{entry.manifest_id}</code>
      </span>
      {entry.lcu && (
        <span>
          LCU <code title={entry.lcu.manifest_id}>{entry.lcu.manifest_id}</code>
        </span>
      )}
    </span>
  );
}

export function sameVersion(entry: ManifestRow) {
  const version = gameVersion(entry.version);
  if (!version) return;
  return [...opened.values()].find(
    (item) => gameVersion(item.version) === version && manifestKey(item) !== manifestKey(entry),
  );
}
