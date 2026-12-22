/**
 * 把宿主提供的一份可播放文件映射为一个示例对象。只依赖公开类型和浏览器，
 * 不附带游戏资源，不扫描文件夹，不连接 LAU。宿主应先取得文件的合法使用权。
 * @param {import('../index').Resources} resources
 * @param {File} original
 * @returns {import('../index').Backend}
 */
export function exampleBackend(resources, original) {
  const ref = crypto.randomUUID();
  const version = crypto.randomUUID();
  const stamp = crypto.randomUUID();
  const source = 'example/original';
  const locale = 'en_US';
  const id = 101;
  const champion = 'Example';
  const event = 'Play_Example_R';
  const submitted = new Set();
  /** @type {Set<import('../index').PreviewSession>} */
  const sessions = new Set();
  let closed = false;

  /** @param {import('../index').TrackScope} scope */
  function check(scope) {
    if (
      closed ||
      scope.source_ref !== ref ||
      scope.source_stamp !== version ||
      scope.locale !== locale ||
      scope.champion !== champion ||
      scope.map !== undefined ||
      scope.library ||
      scope.client ||
      scope.skin_ids?.some((skin) => skin !== 0) ||
      scope.lobby ||
      scope.category
    )
      throw new Error('Choose the example again.');
  }
  /** @param {import('../index').Position} item */
  function validate(item) {
    check(item.scope);
    if (
      item.stamp !== stamp ||
      item.id !== id ||
      item.source !== source ||
      (item.preferred && item.preferred !== event)
    )
      throw new Error('The selected location has changed.');
  }
  return {
    async describe() {
      return {
        api: { major: 1, minor: 0 },
        backend: { name: 'Example', version: '1.0' },
        resources: { format: resources.format, revision: resources.revision },
        capabilities: {
          sources: ['game'],
          targets: ['champion'],
          selection: 'listing',
          preview: { seek: true },
          delivery: { targets: ['download'], formats: ['wem'] },
        },
      };
    },
    async resources({ revision }) {
      if (revision !== resources.revision) throw new Error('Reload resources.');
      return resources;
    },
    async chooseSource(input, { signal }) {
      signal.throwIfAborted();
      if (input.kind !== 'pick') return { status: 'unsupported' };
      return { status: 'chosen', source_ref: ref, locale };
    },
    async open(input, { signal }) {
      signal.throwIfAborted();
      if (closed || input.source_ref !== ref || (input.locale && input.locale !== locale))
        throw new Error('Unknown example.');
      return {
        source_ref: ref,
        source_stamp: version,
        locale,
        locales: [locale],
        metadata_locale: locale,
        label: 'Example',
        builds: { content: '1.0' },
        entries: [{ id: champion, name: champion, group: 'champion', number: 1 }],
      };
    },
    async details(scope, { signal }) {
      signal.throwIfAborted();
      check(scope);
      return { skins: [{ skin: 0, name: 'Example' }], abilities: { R: 'Tone' } };
    },
    async media(query, { signal }) {
      signal.throwIfAborted();
      check(query);
      if (query.known_stamp === stamp) return { unchanged: true, stamp };
      return {
        stamp,
        tracks: [{ id, source, bytes: original.size, type: 'SFX' }],
        events: [
          { name: event, category: 'Example', tag: 'R', group: 'ability', slot: 'R', targets: [[id, source]] },
        ],
      };
    },
    openPreview({ item, save }, { signal }) {
      signal.throwIfAborted();
      validate(item);
      if (save) throw new Error('Automatic saving is unavailable.');
      const url = URL.createObjectURL(original);
      const audio = new Audio(url);
      /** @type {Set<()=>void>} */
      const listeners = new Set();
      let released = false;
      /** @type {import('../index').PreviewState['phase']} */
      let phase = 'idle';
      /** @param {import('../index').PreviewState['phase']} next */
      function change(next) {
        if (released) return;
        phase = next;
        for (const notify of listeners) notify();
      }
      audio.onplaying = () => change('playing');
      audio.onended = () => change('ended');
      audio.onerror = () => change('failed');
      audio.onloadedmetadata = () => change(phase);
      /** @type {import('../index').PreviewSession} */
      const session = {
        snapshot: () => ({
          phase,
          position: audio.currentTime,
          duration: Number.isFinite(audio.duration) ? audio.duration : null,
          error: phase === 'failed' ? { error: 'Cannot decode this example.' } : undefined,
        }),
        subscribe(notify) {
          listeners.add(notify);
          return () => listeners.delete(notify);
        },
        play() {
          change('loading');
          return audio.play();
        },
        pause() {
          audio.pause();
          change('paused');
        },
        stop() {
          audio.pause();
          audio.currentTime = 0;
          change('stopped');
        },
        setVolume(value, muted) {
          audio.volume = value;
          audio.muted = muted;
        },
        setLoop(enabled) {
          audio.loop = enabled;
        },
        seek(seconds) {
          audio.currentTime = seconds;
          change(phase);
        },
        release() {
          if (released) return;
          released = true;
          sessions.delete(session);
          listeners.clear();
          audio.pause();
          audio.removeAttribute('src');
          audio.load();
          URL.revokeObjectURL(url);
        },
      };
      sessions.add(session);
      return session;
    },
    async deliver(input, { signal }) {
      signal.throwIfAborted();
      if (input.target !== 'download' || input.format !== 'wem' || input.items.length !== 1)
        return { status: 'unsupported' };
      validate(input.items[0]);
      if (!input.submission || submitted.has(input.submission)) return { status: 'expired' };
      submitted.add(input.submission);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(original);
      link.download = original.name;
      link.click();
      // 给浏览器留出接管下载的时间。
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      return { status: 'download_started', count: 1 };
    },
    close() {
      closed = true;
      for (const session of sessions) session.release();
    },
  };
}
