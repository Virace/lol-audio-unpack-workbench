import { useRef, type DragEvent } from 'react';
import { Icon } from '../shared/Icon';
import { Expand } from '../shared/Expand';
import { t } from '../shared/i18n';
import { ManifestMenu, type ManifestMenuProps } from './ManifestMenu';
import { fileError, hasLcu, type ManifestDraft, type Role } from './manifest-input';

type Props = ManifestMenuProps & {
  loading: boolean;
  loadVersions?: boolean;
  manual?: ManifestDraft;
  paired: boolean;
  supported: boolean;
  edit: (draft: ManifestDraft, error?: string) => void;
};

export function MissingLcu({ paired }: { paired: boolean }) {
  return (
    <p className="manifest-note" role="note">
      <Icon name="info" size={15} />
      {paired
        ? t(
            '未提供 LCU，英雄和皮肤列表可能不全，仍可试听。',
            'Without LCU, champion and skin lists may be incomplete. You can still preview audio.',
          )
        : t(
            '当前后端仅支持 GAME，英雄和皮肤列表可能不全，仍可试听。',
            'This backend supports GAME only. Champion and skin lists may be incomplete. You can still preview audio.',
          )}
    </p>
  );
}

export function ManifestPicker({
  manual,
  paired,
  supported,
  edit,
  rows,
  selected,
  select,
  loading,
  loadVersions,
}: Props) {
  const upload = useRef<HTMLInputElement>(null);
  const gameInput = useRef<HTMLInputElement>(null);
  const target = useRef<Role>('game');
  const empty = { game: '', lcu: '' };
  const typed = useRef<ManifestDraft>(empty);

  function chooseFile(role: Role) {
    target.current = role;
    upload.current?.click();
  }
  function assign(role: Role, value: string | File, error?: string) {
    edit({ ...(manual ?? empty), [role]: value }, error);
  }
  function files(role: Role, items: FileList) {
    if (!items.length) return;
    if (items.length !== 1) {
      edit(manual ?? empty, t('每个位置只能选择一份清单。', 'Choose one manifest per field.'));
      return;
    }
    // 保留选中的错误文件，直到用户移除或重选。避免下次提交误变成仅 GAME。
    const error = fileError(items[0]);
    assign(role, items[0], error && role.toUpperCase() + ' · ' + error);
  }
  function drop(e: DragEvent, role: Role) {
    e.preventDefault();
    e.stopPropagation();
    files(role, e.dataTransfer.files);
  }

  function field(role: Role, value: ManifestDraft[Role]) {
    const label = role.toUpperCase();
    const pick = t('选择 ' + label + ' 清单文件', 'Choose ' + label + ' manifest file');
    const clear = t('移除 ' + label + ' 文件', 'Remove ' + label + ' file');
    return (
      <div
        key={role}
        className="manifest-part"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => drop(e, role)}
      >
        <span className="part-role">{label}</span>
        {typeof value === 'string' ? (
          <>
            <input
              ref={role === 'game' ? gameInput : undefined}
              className="code"
              spellCheck={false}
              autoCapitalize="characters"
              required={role === 'game'}
              aria-label={label + t(' 清单 ID', ' manifest ID')}
              placeholder={
                role === 'lcu'
                  ? t('选填 · 16 位清单 ID', 'Optional · 16-digit ID')
                  : t('16 位清单 ID', '16-digit manifest ID')
              }
              value={value}
              onChange={(e) => assign(role, e.target.value)}
            />
            <button type="button" aria-label={pick} title={pick} onClick={() => chooseFile(role)}>
              <Icon name="folder" size={18} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="manifest-filename"
              title={value.name}
              onClick={() => chooseFile(role)}
            >
              <Icon name="file" size={15} />
              <span>{value.name}</span>
            </button>
            <button type="button" aria-label={clear} title={clear} onClick={() => assign(role, '')}>
              <Icon name="close" size={16} />
            </button>
          </>
        )}
      </div>
    );
  }
  return (
    <div>
      <div className="label modes">
        <b>{manual ? t('游戏清单', 'Manifests') : t('游戏版本', 'Game version')}</b>
        {(rows.length > 0 || (loading && !manual) || loadVersions) && (
          <div>
            {manual ? (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  // 暂时返回列表时保留手输 ID，不把旧文件自动带入下一次检测。
                  typed.current = {
                    game: typeof manual.game === 'string' ? manual.game : '',
                    lcu: typeof manual.lcu === 'string' ? manual.lcu : '',
                  };
                  select(selected);
                }}
              >
                <Icon size={14} name="watch" />
                {t('版本列表', 'Version list')}
              </button>
            ) : (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  edit(typed.current);
                  requestAnimationFrame(() => gameInput.current?.focus());
                }}
              >
                <Icon size={14} name="id" />
                {t('输入 ID 或选择文件', 'Enter IDs or choose files')}
              </button>
            )}
          </div>
        )}
      </div>
      <input
        hidden
        ref={upload}
        type="file"
        accept=".manifest"
        onChange={(e) => {
          if (e.target.files) files(target.current, e.target.files);
          e.target.value = '';
        }}
      />
      {manual ? (
        <div className="manifest-parts">
          {field('game', manual.game)}
          {paired && field('lcu', manual.lcu)}
        </div>
      ) : loading ? (
        <div className="manifest-check">
          <div className="loading-label" role="status">
            <Icon name="spinner" size={15} />
            {t('正在读取版本列表', 'Loading versions')}
          </div>
        </div>
      ) : (
        <ManifestMenu rows={rows} selected={selected} select={select} />
      )}
      <Expand open={supported && (manual ? !hasLcu(manual) : !!selected && !selected.lcu)}>
        <MissingLcu paired={paired} />
      </Expand>
    </div>
  );
}
