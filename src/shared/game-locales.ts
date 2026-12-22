import { t } from './i18n';

// 仅解释地区代码。客户端决定可选配音，资源目录、凭据和文件名始终保留原代码。
const labels: Record<string, [string, string]> = {
  zh_CN: ['简体中文', 'Simplified Chinese'],
  zh_TW: ['繁体中文', 'Traditional Chinese'],
  en_US: ['英语', 'English'],
  en_GB: ['英语（英国）', 'English (UK)'],
  en_AU: ['英语（澳大利亚）', 'English (Australia)'],
  en_PH: ['英语（菲律宾）', 'English (Philippines)'],
  en_SG: ['英语（新加坡）', 'English (Singapore)'],
  ja_JP: ['日语', 'Japanese'],
  ko_KR: ['韩语', 'Korean'],
  fr_FR: ['法语', 'French'],
  de_DE: ['德语', 'German'],
  ru_RU: ['俄语', 'Russian'],
  ar_AE: ['阿拉伯语', 'Arabic'],
  cs_CZ: ['捷克语', 'Czech'],
  el_GR: ['希腊语', 'Greek'],
  hu_HU: ['匈牙利语', 'Hungarian'],
  it_IT: ['意大利语', 'Italian'],
  pl_PL: ['波兰语', 'Polish'],
  ro_RO: ['罗马尼亚语', 'Romanian'],
  tr_TR: ['土耳其语', 'Turkish'],
  es_ES: ['西班牙语（欧洲）', 'Spanish (Europe)'],
  es_MX: ['西班牙语（拉美）', 'Spanish (Latin America)'],
  es_AR: ['西班牙语（阿根廷）', 'Spanish (Argentina)'],
  pt_BR: ['葡萄牙语（巴西）', 'Portuguese (Brazil)'],
  th_TH: ['泰语', 'Thai'],
  vi_VN: ['越南语', 'Vietnamese'],
};

export function localeName(code: string) {
  if (code === 'default') return t('客户端默认语言', 'Client default');
  const key = code === 'zh' ? 'zh_CN' : code === 'en' ? 'en_US' : code.replace('-', '_');
  return Object.hasOwn(labels, key) ? t(...labels[key]) : code;
}

export function localeLabel(code: string) {
  const name = localeName(code);
  return name === code ? code : name + ' · ' + code;
}
