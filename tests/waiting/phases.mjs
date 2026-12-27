export async function phases(request, { until, query, sleep, text, check }) {
  await until('无进度回报的等待', () => query('#result-progress .spinning-record'));
  await sleep(380);
  request.emit('waiting');
  await sleep(360);
  for (let n = 1; n <= 8; n++) {
    request.emit('reading', n * 63123, { completed: n, total: 10 });
    await sleep(145);
  }
  await until('实时速率', () => query('#result-progress .read-rate'));
  await until('空档撤下过期速率', () => !query('#result-progress .read-rate'));
  request.emit('retrying', 0, { attempt: 2, max_attempts: 3 });
  await until('重试', () => text('#result-progress .read-label').includes('2 / 3'));
  await sleep(320);
  request.emit('cached', 0, { completed: 9, total: 10 });
  await until('缓存', () => query('#result-progress [data-phase=cached]'));
  check(!query('#result-progress .read-rate'), '缓存仍展示速度');
}

export function verifyPhases(a, check) {
  check(
    a.rates.filter((rate) => /\d/.test(rate)).length >= 2 &&
      ['reading', 'cached', 'retrying', 'processing', 'waiting'].every((p) => a.phases.includes(p)),
    '回报覆盖不足',
  );
}
