import type { ManifestChoice } from '../../contract/v1';
import { openedManifests as opened, type Source } from '../shared/game-source';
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
export type EntryProps = SourceProps & { managed?: boolean; existing?: ManifestChoice };

export function ManifestId({ id }: { id: string }) {
  return <code title={id}>{id}</code>;
}

export function sameBuild(entry: ManifestChoice) {
  return [...opened.values()].find(
    (item) => item.version === entry.version && item.manifest_id !== entry.manifest_id,
  );
}
