import { Icon } from '../shared/Icon';
import { directories } from '../shared/paths';
import { capabilities, has, hasLobby } from '../shared/runtime';
import { formatNumber, language, t } from '../shared/i18n';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { batchFormats as formats, batchSamples as samples, oggNote } from '../delivery/formats';
import { Segments } from '../shared/Segments';
import { onlyLobby, supportsLobby, type BatchState, type Patch, type Source } from './batch-model';
import { batchActionLabel } from '../tasks/task-view';
import { batchExportAvailable, supportsTaskFormat } from '../tasks/submission';
import { filterLabels, lobbyLabel, scopeHint } from './batch-labels';
import type { BatchRange } from './batch-range';

type Props = {
  source: Source;
  state: BatchState;
  range: BatchRange;
  patch: Patch;
  library: string;
  busy: boolean;
  browse: () => void;
  reset: () => void;
  start: () => void;
};

function options<T extends string>(labels: Record<T, string>) {
  return Object.entries(labels) as [T, string][];
}

function outputHint(state: BatchState) {
  if (!state.saveAs)
    return t(
      '默认按语言、英雄或地图和皮肤整理，不带版本号。',
      'Grouped by audio language, champion or map, and skin. No version folder.',
    );
  if (state.organized)
    return state.includeVersion
      ? t('本次按原目录结构保存，另加游戏版本目录。', 'Keep the folder structure and add a game version folder.')
      : t('本次按原目录结构保存。', 'Keep the default folder structure.');
  return state.includeVersion
    ? t('本次直接保存文件，另加游戏版本目录。', 'Group files by game version only.')
    : t('本次直接保存文件。', 'Save files directly in this folder.');
}

function FormatFields({ state, patch }: Pick<Props, 'state' | 'patch'>) {
  const field = useRef<HTMLDivElement>(null);
  const before = useRef<number | null>(null);
  const lang = language();
  const formatChoices = useMemo(
    () => options(formats).filter(([id]) => capabilities.delivery.formats.includes(id)),
    [lang],
  );
  const formatLabel = t('导出格式', 'Export format');
  function changeFormat(format: BatchState['format']) {
    if (state.format === format) return;
    before.current = field.current?.getBoundingClientRect().height ?? null;
    patch({ format });
  }
  useLayoutEffect(() => {
    const node = field.current;
    const from = before.current;
    before.current = null;
    if (!node || from == null || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const height = node.getBoundingClientRect().height;
    const animation = node.animate(
      [
        { height: from + 'px', opacity: 0.5, overflow: 'clip' },
        { height: height + 'px', opacity: 1, overflow: 'clip' },
      ],
      { duration: 180, easing: 'cubic-bezier(.2,.75,.2,1)' },
    );
    return () => animation.cancel();
  }, [state.format]);
  return (
    <>
      <b>{formatLabel}</b>
      <div className="seg" role="group" aria-label={formatLabel}>
        <Segments options={formatChoices} value={state.format} onChange={changeFormat} batchKey="format" />
      </div>
      <div id="batch-format-fields" ref={field}>
        {capabilities.delivery.keepOgg && state.format !== 'wem' && <small>{oggNote()}</small>}
        <div className="batch-sample" id="batch-sample" hidden={state.format === 'wem'}>
          <label htmlFor="batch-sample-format">{t('WAV 采样格式', 'WAV samples')}</label>
          <select
            className="input"
            data-field="sample_format"
            id="batch-sample-format"
            value={state.sample_format}
            onChange={(event) =>
              patch({ sample_format: event.currentTarget.value as BatchState['sample_format'] })
            }
          >
            {!capabilities.delivery.samples?.includes(state.sample_format) && (
              <option disabled value={state.sample_format}>
                {samples[state.sample_format]} · {t('不可用', 'Unavailable')}
              </option>
            )}
            {options(samples)
              .filter(([id]) => capabilities.delivery.samples?.includes(id))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </div>
        <div id="batch-hardlink" hidden={state.format === 'wav' || !has('library')}>
          <label className="batch-option">
            <input
              type="checkbox"
              data-field="hardlink"
              checked={state.hardlink}
              onChange={(event) => patch({ hardlink: event.currentTarget.checked })}
            />
            {t('原件使用硬链接', 'Use hard links for originals')}
          </label>
          <div className="batch-hint">
            {t(
              '同一盘上共用一份数据，节省空间。删除导出文件不影响原件，原地修改会改动原件。WAV 单独保存。',
              'Saves space on the same drive. Deleting an export leaves the original intact. Editing it in place also changes the original. WAV files are saved separately.',
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function ExportOptions({ state, range, patch, reset, browse, library }: Props) {
  const grouped = !state.saveAs || state.organized;
  return (
    <>
      {state.action === 'export' && (
        <div className="batch-fields">
          <FormatFields state={state} patch={patch} />
        </div>
      )}
      <div className="batch-fields batch-delivery">
        {state.action === 'export' && (
          <>
            <div className="hero-row">
              <label htmlFor="batch-output">
                <b id="batch-path-label">
                  {state.saveAs
                    ? t('本次另存到', 'Save this batch to')
                    : t('默认导出目录', 'Default export folder')}
                </b>
              </label>
              <button className="btn btn-ghost btn-xs" data-b="default-output" onClick={reset}>
                {t('恢复默认目录', 'Use default')}
              </button>
            </div>
            <div className="batch-path">
              <input
                className="input mono"
                data-field="output"
                id="batch-output"
                placeholder={t('输入或粘贴完整的本机目录', 'Enter a full local path')}
                value={state.output}
                onChange={(event) => patch({ output: event.currentTarget.value, saveAs: true })}
              />
              {has('picker') && directories.desktop && (
                <button
                  className="btn btn-sec btn-sm"
                  data-b="output"
                  aria-label={t('另存到其他目录', 'Choose a different export folder')}
                  onClick={browse}
                >
                  {t('浏览…', 'Browse…')}
                </button>
              )}
            </div>
            <div className="batch-line" id="batch-save-as" hidden={!state.saveAs}>
              <label className="batch-option">
                <input
                  type="checkbox"
                  data-field="organized"
                  checked={state.organized}
                  onChange={(event) => patch({ organized: event.currentTarget.checked })}
                />
                {t('保留目录结构', 'Keep folder structure')}
              </label>
              <label className="batch-option">
                <input
                  type="checkbox"
                  data-field="includeVersion"
                  checked={state.includeVersion}
                  onChange={(event) => patch({ includeVersion: event.currentTarget.checked })}
                />
                {t('加入游戏版本号', 'Add game version folder')}
              </label>
            </div>
            <div className="batch-hint" id="batch-output-hint">
              {outputHint(state)}
            </div>
          </>
        )}
        {has('library') && (
          <>
            <label className="batch-option">
              <input
                id="batch-library-only"
                type="checkbox"
                checked={state.action === 'archive'}
                onChange={(e) => patch({ action: e.currentTarget.checked ? 'archive' : 'export' })}
              />
              {t('仅保存到媒体库', 'Save to library only')}
            </label>
            {state.action === 'export' ? (
              <div className="batch-hint">
                {t('导出时原件也会保存在媒体库。', 'Exporting also saves originals to the library.')}
              </div>
            ) : (
              <>
                <div className="batch-hint mono">{library}</div>
                <div className="batch-hint">
                  {t(
                    '保留原件和来源，相同内容只存一份。不另建导出文件。',
                    'Save originals and their sources once. No separate files are exported.',
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
      {state.action === 'export' && (
        <details
          className="batch-advanced"
          open={state.advanced}
          onToggle={(event) => {
            if (event.currentTarget.open !== state.advanced) patch({ advanced: event.currentTarget.open });
          }}
        >
          <summary>{t('分组与副本', 'Grouping and copies')}</summary>
          <div className="batch-fields">
            <div className="batch-line batch-grouping">
              <label className="batch-option">
                <input
                  type="checkbox"
                  data-field="group_type"
                  disabled={!grouped}
                  checked={grouped && state.group_type}
                  onChange={(event) => patch({ group_type: event.currentTarget.checked })}
                />
                {t('按类型分目录', 'Group by type')}
              </label>
              <label className="batch-option">
                <input
                  type="checkbox"
                  data-field="group_event"
                  disabled={!grouped}
                  checked={grouped && state.group_event}
                  onChange={(event) => patch({ group_event: event.currentTarget.checked })}
                />
                {t('按事件分目录', 'Group by event')}
              </label>
            </div>
            <label className="batch-option" hidden={!!range.selected.length && !range.hasHero}>
              <input
                type="checkbox"
                data-field="separate"
                disabled={!grouped || state.group_event}
                checked={grouped && (state.separate || state.group_event)}
                onChange={(event) => patch({ separate: event.currentTarget.checked })}
              />
              {t('按来源分别导出，保留重复原件', 'Keep duplicates from separate sources')}
            </label>
            <div id="batch-group-note" className="batch-hint">
              {grouped
                ? t('按事件分目录会保留各来源的文件。', 'Grouping by event keeps a file for each source.')
                : t('直接保存时不创建类型或事件目录。', 'No type or event folders will be created.')}
            </div>
          </div>
        </details>
      )}
    </>
  );
}

function ContentFilters({ source, state, range, patch }: Props) {
  const heroOptions = !range.selected.length || range.hasHero;
  const lang = language();
  const filterChoices = useMemo(
    () => options(filterLabels()).filter(([filter]) => filter !== 'onlyLobby' || hasLobby(source)),
    [lang, source],
  );
  const showLobby = heroOptions && hasLobby(source) && supportsLobby(state.filter);
  const audioLabel = t('音频内容', 'Audio');
  const count = range.waiting ? '…' : formatNumber(range.selected.length);
  return (
    <div className="batch-fields">
      <div className="hero-row">
        <b id="batch-scope">{audioLabel}</b>
        <span id="batch-count">{t(`已选 ${count} 个对象`, `${count} selected`)}</span>
      </div>
      <div className="batch-contents seg" role="group" aria-label={audioLabel}>
        <Segments
          options={filterChoices}
          value={state.filter}
          onChange={(filter) => patch({ filter })}
          batchKey="filter"
        />
      </div>
      <div id="batch-filter-options">
        <label className="batch-option" id="batch-lobby" hidden={!showLobby}>
          <input
            type="checkbox"
            data-field="lobby"
            checked={state.lobby}
            onChange={(event) => patch({ lobby: event.currentTarget.checked })}
          />
          <span>{showLobby && t('包含', 'Include ') + lobbyLabel(state.filter)}</span>
        </label>
        <div id="batch-lobby-info" className="batch-hint" hidden={!onlyLobby(state)}>
          {t(
            '只处理选用语音、禁用语音和选人音效，按所选模式获取，不分皮肤。',
            'Only pick and ban lines and champion select SFX for the selected modes. Skins do not affect lobby audio.',
          )}
        </div>
        <div
          id="batch-unique"
          hidden={(has('setup') && state.action !== 'archive') || !has('sharing') || !heroOptions}
        >
          <label className="batch-option">
            <input
              type="checkbox"
              data-field="unique_only"
              checked={state.unique_only}
              onChange={(event) => patch({ unique_only: event.currentTarget.checked })}
            />
            {t('仅取独有音频', 'Unique audio only')}
          </label>
          <div className="batch-hint">{scopeHint(state.unique_only, onlyLobby(state), range.includesMap)}</div>
        </div>
      </div>
    </div>
  );
}

export function BatchDelivery(props: Props) {
  const { state, range, busy, start } = props;
  const isExport = state.action === 'export';
  const reason = busy
    ? t('当前操作结束后可提交', 'Wait for the current operation to finish.')
    : range.waiting
      ? t('正在核对所选内容', 'Checking selected audio…')
      : !range.selected.length
        ? t('请先选择与筛选条件匹配的对象', 'Select a target that matches the audio filter.')
        : isExport && (!batchExportAvailable() || !supportsTaskFormat(state))
          ? t('当前服务不支持此批量导出格式', 'This batch export format is unavailable.')
          : isExport && !state.output.trim()
            ? t('请填写导出目录', 'Enter an export folder.')
            : '';
  return (
    <>
      <div className="right-scroll">
        <div id="batch-options">
          <ContentFilters {...props} />
          <ExportOptions {...props} />
        </div>
      </div>
      <div className="batch-submit">
        {reason && (
          <div className="batch-hint" id="batch-blocked" role="status">
            {reason}
          </div>
        )}
        <button
          id="batch-go"
          className="btn btn-primary"
          data-b="start"
          disabled={!!reason}
          aria-describedby={reason ? 'batch-blocked' : undefined}
          onClick={start}
        >
          {isExport ? t('批量导出 · ', 'Export batch · ') + formats[state.format] : batchActionLabel(state.action)}{' '}
          <Icon name="forward" />
        </button>
      </div>
    </>
  );
}
