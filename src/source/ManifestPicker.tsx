import { useRef, type DragEvent } from 'react';
import { Icon } from '../shared/Icon';
import { Expand } from '../shared/Expand';
import { t } from '../shared/i18n';
import { displayVersion, manifestKey, manifestLabel, type ManifestRow } from '../shared/manifests';
import { ManifestIds } from './manifest-session';
import { ManifestMenu } from './ManifestMenu';
import { fileError, hasLcu, type ManifestDraft, type Role } from './manifest-input';

type Props = {
  rows: ManifestRow[];
  index: number;
  manual?: ManifestDraft;
  paired: boolean;
  supported: boolean;
  select: (index: number) => void;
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

export function ManifestPicker({ rows, index, manual, paired, supported, select, edit }: Props) {
  const upload = useRef<HTMLInputElement>(null);
  const gameInput = useRef<HTMLInputElement>(null);
  const target = useRef<Role>('game');
  const selected = rows[index];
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

  function field(role: Role, value: string | File) {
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
        <div>
          {manual ? (
            rows.length > 0 && (
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  // 暂时返回列表时保留手输 ID，不把旧文件自动带入下一次检测。
                  typed.current = {
                    game: typeof manual.game === 'string' ? manual.game : '',
                    lcu: typeof manual.lcu === 'string' ? manual.lcu : '',
                  };
                  select(index);
                }}
              >
                <Icon size={14} name="watch" />
                {t('版本列表', 'Version list')}
              </button>
            )
          ) : (
            <>
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  edit(typed.current);
                  requestAnimationFrame(() => gameInput.current?.focus());
                }}
              >
                <Icon size={14} name="id" />
                {t('输入 ID', 'Enter ID')}
              </button>
              <button className="text-button" type="button" onClick={() => chooseFile('game')}>
                <Icon size={14} name="file" />
                {t('选择文件', 'Choose file')}
              </button>
            </>
          )}
        </div>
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
      ) : (
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, 'game')}>
          <ManifestMenu
            name={[
              t('选择游戏版本', 'Select game version'),
              displayVersion(selected),
              manifestLabel(selected),
            ].join(' · ')}
            label={
              <>
                <Icon name="file" />
                <strong>{displayVersion(selected)}</strong>
                <ManifestIds entry={selected} />
              </>
            }
          >
            {rows.map((row, i) => (
              <button
                type="button"
                key={manifestKey(row)}
                className={index === i ? 'selected' : ''}
                aria-pressed={index === i}
                onClick={() => select(i)}
              >
                <b>{displayVersion(row)}</b>
                <ManifestIds entry={row} />
                {index === i && <Icon name="check" size={14} />}
              </button>
            ))}
          </ManifestMenu>
        </div>
      )}
      <Expand open={supported && !(manual ? hasLcu(manual) : selected.lcu)}>
        <MissingLcu paired={paired} />
      </Expand>
    </div>
  );
}
