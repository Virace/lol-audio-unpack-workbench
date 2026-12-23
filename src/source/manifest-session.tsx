import type { ManifestChoice } from '../../contract/v1';
import { openedManifests as opened, type Source } from '../shared/game-source';
import { RequestFailure } from '../shared/http';
import type { ReactNode } from 'react';

export { opened };
export type SourceProps = {
  source: Source | null;
  attach: (source: Source) => void;
  storage?: {
    field: (busy: boolean) => ReactNode;
    invalid: boolean;
    save: (signal: AbortSignal) => Promise<void>;
  };
};
export type EntryProps = SourceProps & { managed?: boolean; existing?: ManifestChoice; initialId?: string };

export function expired(reason: unknown) {
  const issue = reason instanceof RequestFailure ? reason.record : reason;
  return !!issue && typeof issue === 'object' && 'error_code' in issue && issue.error_code === 'expired';
}

export function withManifest(source: Source, entry: ManifestChoice): Source {
  const manifest = { ...entry, locale: source.locale, locales: source.locales };
  opened.set(manifest.manifest_id, manifest);
  return { ...source, manifest };
}

export function ManifestId({ id }: { id: string }) {
  return <code title={id}>{id}</code>;
}

export function sameBuild(entry: ManifestChoice) {
  return [...opened.values()].find(
    (item) => item.version === entry.version && item.manifest_id !== entry.manifest_id,
  );
}
