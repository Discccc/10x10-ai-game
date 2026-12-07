'use strict';

// Mirrors the frozen Python registry. The parity test reads the real registry.
const providers = new Map(Object.entries({
  deepseek: 'https://api.deepseek.com',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  kimi: 'https://api.moonshot.cn/v1',
  glm: 'https://open.bigmodel.cn/api/paas/v4',
  doubao: 'https://ark.cn-beijing.volces.com/api/v3',
  custom: null,
}));
const officialAliases = {
  deepseek: ['https://api.deepseek.com/v1'],
  kimi: ['https://api.moonshot.ai/v1'],
  qwen: [
    'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    'https://dashscope-us.aliyuncs.com/compatible-mode/v1',
  ],
};
const officialOwners = new Map([
  ...Array.from(providers, ([id, endpoint]) => endpoint && [new URL(endpoint).hostname, id]).filter(Boolean),
  ['api.moonshot.ai', 'kimi'], ['api.kimi.com', 'kimi'],
  ['api.z.ai', 'glm'], ['dashscope-intl.aliyuncs.com', 'qwen'], ['dashscope-us.aliyuncs.com', 'qwen'],
]);
const workspacePattern = /^https:\/\/[a-z0-9-]+\.(cn-beijing|cn-hongkong|ap-southeast-1|us-east-1)\.maas\.aliyuncs\.com\/compatible-mode\/v1$/;
const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;
const modelPattern = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,191}$/;
const reasoningPattern = /^[a-z0-9_-]{1,32}$/;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeEndpoint(value) {
  if (typeof value !== 'string' || value.length > 512 || /[^\x21-\x7e]/.test(value)) return null;
  const match = /^https:\/\/([^/:]+)(?::443)?((?:\/[a-z0-9_.~-]+)*\/?)$/i.exec(value);
  if (!match) return null;
  const host = match[1].toLowerCase();
  const route = match[2];
  if (!hostPattern.test(host) || route.split('/').some((part) => part === '.' || part === '..')) return null;
  return 'https://' + host + route.replace(/\/$/, '');
}

function endpointKind(providerId, endpoint) {
  if (endpoint === providers.get(providerId) || officialAliases[providerId]?.includes(endpoint) ||
      (providerId === 'qwen' && workspacePattern.test(endpoint))) return 'official';
  const host = new URL(endpoint).hostname;
  const owner = host.endsWith('.maas.aliyuncs.com') ? 'qwen' : officialOwners.get(host);
  return owner && owner !== providerId ? null : 'custom';
}

function validateScope(value) {
  if (!isRecord(value) || !providers.has(value.providerId)) return null;
  const { providerId, normalizedEndpoint, scopeKey } = value;
  const endpoint = normalizeEndpoint(normalizedEndpoint);
  if (!endpoint || endpoint !== normalizedEndpoint || scopeKey !== providerId + '::' + endpoint) return null;
  const kind = endpointKind(providerId, endpoint);
  // An explicitly entered official alias uses the UI's custom input mode.
  if (!kind || (value.endpointKind !== 'custom' && (value.endpointKind !== 'official' || kind !== 'official'))) {
    return null;
  }
  return scopeKey;
}

function sanitizePreferences(value, sessionKeys = []) {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.providers)) return null;
  const clean = { version: 1, lastProviderId: providers.has(value.lastProviderId) ? value.lastProviderId : null, providers: {} };
  const containsSessionKey = (text) => text && sessionKeys.some((key) => text.includes(key));
  for (const providerId of providers.keys()) {
    const entry = value.providers[providerId];
    if (!isRecord(entry)) continue;
    const { modelId, reasoningEffort } = entry;
    const useCustomBaseUrl = providerId === 'custom' || entry.useCustomBaseUrl === true;
    const endpoint = useCustomBaseUrl ? normalizeEndpoint(entry.customBaseUrl) : null;
    clean.providers[providerId] = {
      modelId: typeof modelId === 'string' && modelPattern.test(modelId) &&
        !containsSessionKey(modelId) ? modelId : '',
      useCustomBaseUrl,
      customBaseUrl: endpoint && endpointKind(providerId, endpoint) && !containsSessionKey(endpoint)
        ? endpoint : null,
      reasoningEffort: typeof reasoningEffort === 'string' && reasoningPattern.test(reasoningEffort) &&
        !containsSessionKey(reasoningEffort) ? reasoningEffort : null,
    };
  }
  return clean;
}

function validKey(key) {
  return typeof key === 'string' && key.length >= 1 && key.length <= 4096 && !/[^\x21-\x7e]/.test(key);
}

module.exports = { normalizeEndpoint, sanitizePreferences, validateScope, validKey };
