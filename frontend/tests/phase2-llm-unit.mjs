import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-p2-fe-unit-'));

async function loadTsModule(relPath) {
  const entry = path.join(frontendDir, relPath);
  const outfile = path.join(tmpDir, `${path.basename(relPath, '.ts')}.mjs`);
  await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    external: ['three'],
  });
  return import(pathToFileURL(outfile).href);
}

const SAMPLE_CATALOG = {
  providers: [
    {
      provider_id: 'deepseek',
      display_name: 'DeepSeek',
      protocol: 'chat_completions',
      default_base_url: 'https://api.deepseek.com',
      models: [
        { model_id: 'deepseek-flash', capabilities: { tool_calling: true, reasoning_options: ['off', 'low', 'high', 'max'] } },
        { model_id: 'deepseek-v4-pro', capabilities: { tool_calling: true, reasoning_options: ['off', 'low', 'high', 'max'] } },
      ],
    },
    {
      provider_id: 'openai',
      display_name: 'OpenAI',
      protocol: 'responses',
      default_base_url: 'https://api.openai.com/v1',
      models: [
        { model_id: 'gpt-5-mini', capabilities: { tool_calling: true, reasoning_options: ['minimal', 'low', 'medium', 'high'] } },
        { model_id: 'gpt-4.1-mini', capabilities: { tool_calling: true, reasoning_options: [] } },
      ],
    },
    {
      provider_id: 'anthropic',
      display_name: 'Anthropic',
      protocol: 'messages',
      default_base_url: 'https://api.anthropic.com/v1',
      models: [
        { model_id: 'claude-sonnet-4-6', capabilities: { tool_calling: true, reasoning_options: ['low', 'medium', 'high', 'max'] } },
      ],
    },
    {
      provider_id: 'google',
      display_name: 'Google Gemini',
      protocol: 'generate_content',
      default_base_url: 'https://generativelanguage.googleapis.com/v1beta',
      models: [
        { model_id: 'gemini-3.6-flash', capabilities: { tool_calling: true, reasoning_options: ['minimal', 'low', 'medium', 'high'] } },
      ],
    },
    {
      provider_id: 'qwen',
      display_name: 'Qwen（阿里云百炼）',
      protocol: 'chat_completions',
      default_base_url: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      models: [{ model_id: 'qwen3.6-plus', capabilities: { tool_calling: true, reasoning_options: ['off', 'on'] } }],
    },
    {
      provider_id: 'kimi',
      display_name: 'Kimi',
      protocol: 'chat_completions',
      default_base_url: 'https://api.moonshot.cn/v1',
      models: [{ model_id: 'kimi-k2.5', capabilities: { tool_calling: true, reasoning_options: ['off', 'on'] } }],
    },
    {
      provider_id: 'glm',
      display_name: 'GLM（智谱）',
      protocol: 'chat_completions',
      default_base_url: 'https://open.bigmodel.cn/api/paas/v4',
      models: [{ model_id: 'glm-5.2', capabilities: { tool_calling: true, reasoning_options: ['off', 'on'] } }],
    },
    {
      provider_id: 'doubao',
      display_name: '豆包（火山方舟）',
      protocol: 'chat_completions',
      default_base_url: 'https://ark.cn-beijing.volces.com/api/v3',
      models: [
        { model_id: 'doubao-seed-2-1-pro-260915', capabilities: { tool_calling: true, reasoning_options: ['off', 'low', 'medium', 'high'] } },
      ],
    },
    {
      provider_id: 'custom',
      display_name: '自定义 OpenAI Compatible',
      protocol: 'chat_completions',
      default_base_url: null,
      models: [],
    },
  ],
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

try {
  const api = await loadTsModule('src/engine/gameApiClient.ts');
  const studio = await loadTsModule('src/engine/llmStudio.ts');
  const storage = await loadTsModule('src/engine/llmConfigStorage.ts');
  const bp = await loadTsModule('src/engine/wallBlueprint.ts');
  const term = await loadTsModule('src/engine/terminalState.ts');

  const snapOpts = {
    active: true,
    interactive: true,
    scanMode: 'none',
    scanProgress: 0,
    resonanceActive: false,
    reducedMotion: false,
  };

  await test('Catalog validation accepts all 9 official configs + future dynamic provider', () => {
    const validated = api.validateLlmCatalog(SAMPLE_CATALOG);
    assert.ok(validated);
    assert.equal(validated.providers.length, 9);

    const extended = {
      providers: [
        ...SAMPLE_CATALOG.providers,
        {
          provider_id: 'mistral',
          display_name: 'Mistral Future',
          protocol: 'chat_completions',
          default_base_url: 'https://api.mistral.ai/v1',
          models: [{ model_id: 'mistral-large', capabilities: { tool_calling: true, reasoning_options: [] } }],
        },
      ],
    };
    const validatedExt = api.validateLlmCatalog(extended);
    assert.ok(validatedExt);
    assert.equal(validatedExt.providers.length, 10);

    assert.equal(
      api.validateLlmCatalog({
        providers: [{ ...SAMPLE_CATALOG.providers[0], default_base_url: 'http://insecure.example' }],
      }),
      null
    );
  });

  await test('Trace parser accepts 192-char Model ID, provider_id, reasoning_effort, reasoning_tokens and rejects 193-char', () => {
    const id192 = 'm' + 'a'.repeat(191);
    const id193 = 'm' + 'a'.repeat(192);
    const ids = { game_id: 'g1', lifecycle_id: 'l1', decision_id: 'd1', state_version: 0 };

    const validPage = {
      ...ids,
      decision_status: 'ready',
      trace_state: 'available',
      earliest_seq: 1,
      next_after_seq: 2,
      has_more: false,
      events: [
        {
          seq: 1,
          elapsed_ms: 12.5,
          duration_ms: null,
          attempt_index: 1,
          type: 'model_request_started',
          payload: {
            provider_id: 'openai',
            reasoning_effort: 'medium',
            model: id192,
            tool_names: ['place_piece'],
            messages: [{ role: 'system', representation: 'redacted', text: null }],
          },
        },
        {
          seq: 2,
          elapsed_ms: 360.2,
          duration_ms: 347.7,
          attempt_index: 1,
          type: 'model_response',
          payload: {
            provider_id: 'openai',
            model: id192,
            finish_reason: 'tool_calls',
            usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140, reasoning_tokens: 25 },
          },
        },
      ],
    };
    const parsed = api.validateLlmTracePage(validPage, ids, undefined, 32);
    assert.ok(parsed);
    assert.equal(parsed.events[0].payload.provider_id, 'openai');
    assert.equal(parsed.events[0].payload.reasoning_effort, 'medium');
    assert.equal(parsed.events[0].payload.model.length, 192);
    assert.equal(parsed.events[1].payload.usage.reasoning_tokens, 25);

    // Missing reasoning_tokens must remain undefined (never coerced to 0)
    const noReasoningPage = structuredClone(validPage);
    delete noReasoningPage.events[1].payload.usage.reasoning_tokens;
    const parsedNoReasoning = api.validateLlmTracePage(noReasoningPage, ids, undefined, 32);
    assert.ok(parsedNoReasoning);
    assert.equal(parsedNoReasoning.events[1].payload.usage.reasoning_tokens, undefined);

    // 193-char model rejected
    const tooLongPage = structuredClone(validPage);
    tooLongPage.events[0].payload.model = id193;
    assert.equal(api.validateLlmTracePage(tooLongPage, ids, undefined, 32), null);
  });

  await test('API Key is never exposed in snapshot and is wiped on provider switch or custom URL edit', () => {
    const mgr = new studio.LlmStudioStateManager();
    const gen = mgr.beginCatalogLoad();
    mgr.applyCatalogSuccess(gen, SAMPLE_CATALOG);
    const secret = 'synthetic-offline-credential';
    mgr.setApiKey(secret);

    const snap1 = mgr.getSnapshot(snapOpts);
    assert.equal(snap1.hasApiKey, true);
    assert.equal(JSON.stringify(snap1).includes(secret), false);

    // Switch provider -> key MUST be wiped
    mgr.selectProvider('openai');
    const snap2 = mgr.getSnapshot(snapOpts);
    assert.equal(snap2.selectedProviderId, 'openai');
    assert.equal(snap2.hasApiKey, false);
    assert.equal(snap2.apiKeyClearSeq, 1);
    assert.ok(snap2.securityNotice);

    // Custom endpoint edit while key is present -> key & confirmation MUST be wiped
    mgr.selectProvider('custom');
    mgr.setCustomBaseUrl('https://gateway-a.example/v1');
    mgr.setAllowCustomEndpoint(true);
    mgr.setApiKey(secret);
    assert.equal(mgr.getSnapshot(snapOpts).hasApiKey, true);

    mgr.setCustomBaseUrl('https://gateway-b.example/v1');
    const snap3 = mgr.getSnapshot(snapOpts);
    assert.equal(snap3.hasApiKey, false);
    assert.equal(snap3.allowCustomEndpoint, false);
    assert.equal(snap3.apiKeyClearSeq, 2);
  });

  await test('Capabilities and reasoning options dynamically update and never claim unknown support', () => {
    const mgr = new studio.LlmStudioStateManager();
    mgr.applyCatalogSuccess(mgr.beginCatalogLoad(), SAMPLE_CATALOG);
    mgr.selectProvider('openai');

    // gpt-5-mini supports minimal/low/medium/high
    let snap = mgr.getSnapshot(snapOpts);
    assert.deepEqual(snap.capabilities.reasoning_options, ['minimal', 'low', 'medium', 'high']);
    assert.equal(snap.capabilities.tool_calling, true);
    assert.equal(mgr.setReasoningEffort('medium'), true);
    assert.equal(mgr.getSnapshot(snapOpts).reasoningEffort, 'medium');

    // Switch to gpt-4.1-mini (no explicit reasoning) -> reasoningEffort resets to null
    mgr.selectCatalogModel('gpt-4.1-mini');
    snap = mgr.getSnapshot(snapOpts);
    assert.deepEqual(snap.capabilities.reasoning_options, []);
    assert.equal(snap.reasoningEffort, null);
    assert.equal(mgr.setReasoningEffort('high'), false);

    // Manual unknown model -> tool_calling is null (unknown), reasoning_options is []
    mgr.setModelId('my-unlisted-model-v9');
    snap = mgr.getSnapshot(snapOpts);
    assert.equal(snap.isCatalogModel, false);
    assert.equal(snap.capabilities.tool_calling, null);
    assert.deepEqual(snap.capabilities.reasoning_options, []);
  });

  await test('Custom endpoint confirmation, billable probe gate, stale invalidation & late response discarding', () => {
    const mgr = new studio.LlmStudioStateManager();
    mgr.applyCatalogSuccess(mgr.beginCatalogLoad(), SAMPLE_CATALOG);

    // Custom provider requires URL + confirmation + API key before connection/tools/launch
    mgr.selectProvider('custom');
    mgr.setModelId('custom-model-1');
    mgr.setCustomBaseUrl('https://gateway.example/v1');
    mgr.setApiKey('phase2-offline-only');
    assert.equal(mgr.canRunValidation('static'), true);
    assert.equal(mgr.canRunValidation('connection'), false);
    assert.equal(mgr.canConfirmLaunch(), false);

    mgr.setAllowCustomEndpoint(true);
    assert.equal(mgr.canRunValidation('connection'), true);
    assert.equal(mgr.canRunValidation('tools'), false); // requires explicit allowBillableProbe
    assert.equal(mgr.canConfirmLaunch(), true);

    mgr.setAllowBillableProbe(true);
    assert.equal(mgr.canRunValidation('tools'), true);

    // Simulate in-flight validation aborted by provider switch -> late response discarded
    const started = mgr.beginValidation('tools');
    assert.equal(started.ok, true);
    mgr.selectProvider('deepseek');
    const acceptedLate = mgr.applyValidationSuccess(
      started.generation,
      'tools',
      {
        provider_id: 'custom',
        model_id: 'custom-model-1',
        endpoint_kind: 'custom',
        reasoning_effort: null,
        capabilities: { tool_calling: null, reasoning_options: [] },
        connection: 'verified',
        tools: 'verified',
        reasoning_check: 'not_checked',
      },
      120
    );
    assert.equal(acceptedLate, false);
    assert.equal(mgr.lateValidationResponsesDiscarded, 1);
    assert.equal(mgr.getSnapshot(snapOpts).toolsStatus, 'not_checked');

    // Validation succeeded then model changed -> validationStale becomes true
    mgr.setApiKey('phase2-offline-only');
    const conn = mgr.beginValidation('connection');
    assert.equal(conn.ok, true);
    assert.equal(
      mgr.applyValidationSuccess(
        conn.generation,
        'connection',
        {
          provider_id: 'deepseek',
          model_id: 'deepseek-flash',
          endpoint_kind: 'official',
          reasoning_effort: null,
          capabilities: { tool_calling: true, reasoning_options: ['off', 'low', 'high', 'max'] },
          connection: 'verified',
          tools: 'not_checked',
          reasoning_check: 'not_checked',
        },
        45
      ),
      true
    );
    assert.equal(mgr.getSnapshot(snapOpts).connectionStatus, 'verified');

    mgr.selectCatalogModel('deepseek-v4-pro');
    const afterChange = mgr.getSnapshot(snapOpts);
    assert.equal(afterChange.connectionStatus, 'not_checked');
    assert.equal(afterChange.validationStale, true);
  });

  await test('Session binding verification catches mismatched provider/model/effort', () => {
    const req = {
      provider_id: 'openai',
      model_id: 'gpt-5-mini',
      api_key: 'phase2-offline-only',
      reasoning_effort: 'medium',
    };
    const baseSession = {
      game_id: 'g1',
      mode: 'llm',
      status: 'ready',
      model: null,
      llm: { provider_id: 'openai', model_id: 'gpt-5-mini', endpoint_kind: 'official', reasoning_effort: 'medium' },
      state: { board: Array.from({ length: 10 }, () => Array(10).fill(0)), score: 0, available_pieces: [[[0, 0]], [[0, 0]], [[0, 0]]], game_over: false },
      lifecycle_id: 'l1',
      state_version: 0,
      successful_steps: 0,
      control_revision: 0,
      run_state: 'active',
      decision: null,
      last_failure: null,
      last_commit: null,
    };
    assert.equal(studio.verifyCreatedLlmSessionBinding(req, baseSession).ok, true);
    assert.equal(
      studio.verifyCreatedLlmSessionBinding(req, { ...baseSession, llm: { ...baseSession.llm, provider_id: 'deepseek' } }).ok,
      false
    );
    assert.equal(
      studio.verifyCreatedLlmSessionBinding(req, { ...baseSession, llm: { ...baseSession.llm, reasoning_effort: 'high' } }).ok,
      false
    );
    assert.equal(studio.verifyCreatedLlmSessionBinding(req, { ...baseSession, llm: null }).ok, false);
  });

  await test('Terminal snapshot freezes authoritative session.llm and blueprint keeps P04 LLM Agent intact', () => {
    const validation = bp.validateBlueprint(bp.WALL_BLUEPRINT);
    assert.equal(validation.valid, true);
    assert.equal(validation.pieceCount, 28);
    assert.equal(validation.coveredCells, 100);
    const p04 = bp.MODE_ENTRY_BY_PIECE_ID.P04;
    assert.equal(p04.mode, 'llm');
    assert.equal(p04.modeLabel, 'LLM Agent');

    const terminalSession = {
      game_id: 'g99',
      mode: 'llm',
      status: 'finished',
      model: null,
      llm: { provider_id: 'anthropic', model_id: 'claude-sonnet-4-6', endpoint_kind: 'official', reasoning_effort: 'high' },
      state: { board: Array.from({ length: 10 }, () => Array(10).fill(0)), score: 300, available_pieces: [null, null, null], game_over: true },
      lifecycle_id: 'l99',
      state_version: 12,
      successful_steps: 12,
      control_revision: 0,
      run_state: 'finished',
      decision: null,
      last_failure: null,
      last_commit: null,
    };
    const frozen = term.freezeAuthoritativeTerminalSnapshot(terminalSession, {
      hadTerminalClearance: false,
      stepsAuthoritative: true,
    });
    assert.equal(frozen.llm.provider_id, 'anthropic');
    assert.equal(frozen.llm.model_id, 'claude-sonnet-4-6');
    assert.equal(frozen.llm.reasoning_effort, 'high');
    assert.equal(Object.isFrozen(frozen.llm), true);
  });

  await test('MM-P2-FE-01.1 unified validation status, on-demand billable dialog gate & player labels', () => {
    const mgr = new studio.LlmStudioStateManager();
    mgr.applyCatalogSuccess(mgr.beginCatalogLoad(), SAMPLE_CATALOG);
    mgr.selectProvider('openai');

    // Simplified provider & reasoning labels
    assert.equal(studio.formatProviderStudioLabel(SAMPLE_CATALOG.providers[3]), 'Gemini');
    assert.equal(studio.formatProviderStudioLabel(SAMPLE_CATALOG.providers[8]), 'Custom API · 自定义接口');
    assert.equal(
      studio.formatProviderStudioLabel({
        provider_id: 'future_ai',
        display_name: 'Future Lab',
        protocol: 'chat_completions',
        default_base_url: 'https://api.future.example/v1',
        models: [],
      }),
      'Future Lab'
    );
    assert.equal(studio.formatReasoningChipLabel(null), '默认');
    assert.equal(studio.formatReasoningChipLabel('medium'), '中');

    // Player-friendly safe errors (zero raw key/code jargon)
    assert.equal(
      api.formatPlayerLlmError({
        ok: false,
        code: 'HTTP_ERROR',
        httpStatus: 401,
        backendCode: 'provider_auth_failed',
        message: 'HTTP 401 sk-never-echo',
      }),
      'API Key 无效，请检查后重试。'
    );
    assert.equal(
      api.formatPlayerLlmError({
        ok: false,
        code: 'HTTP_ERROR',
        httpStatus: 422,
        backendCode: 'provider_tools_unverified',
        message: 'HTTP 422',
      }),
      '当前模型不支持游戏所需能力，请更换模型。'
    );

    // Without API key, unified validation cannot run
    assert.equal(mgr.getSnapshot(snapOpts).unifiedValidationStatus, 'unverified');
    assert.equal(mgr.getSnapshot(snapOpts).canRunUnifiedValidation, false);

    // Add API key -> static passes -> status is static_only (NOT verified!)
    mgr.setApiKey('phase2-offline-key');
    assert.equal(mgr.getSnapshot(snapOpts).canRunUnifiedValidation, true);
    const st = mgr.beginValidation('static');
    assert.equal(st.ok, true);
    mgr.applyValidationSuccess(
      st.generation,
      'static',
      {
        provider_id: 'openai',
        model_id: 'gpt-5-mini',
        endpoint_kind: 'official',
        reasoning_effort: null,
        capabilities: { tool_calling: true, reasoning_options: ['minimal', 'low', 'medium', 'high'] },
        connection: 'not_checked',
        tools: 'not_checked',
        reasoning_check: 'not_checked',
      },
      12
    );
    assert.equal(mgr.getSnapshot(snapOpts).unifiedValidationStatus, 'static_only');

    // Connection only -> connection_only (NEVER promoted to full verified!)
    const conn = mgr.beginValidation('connection');
    assert.equal(conn.ok, true);
    mgr.applyValidationSuccess(
      conn.generation,
      'connection',
      {
        provider_id: 'openai',
        model_id: 'gpt-5-mini',
        endpoint_kind: 'official',
        reasoning_effort: null,
        capabilities: { tool_calling: true, reasoning_options: ['minimal', 'low', 'medium', 'high'] },
        connection: 'verified',
        tools: 'not_checked',
        reasoning_check: 'not_checked',
      },
      28
    );
    assert.equal(mgr.getSnapshot(snapOpts).unifiedValidationStatus, 'connection_only');

    // Cannot begin billable tools probe via confirmAndBeginToolsValidation without opening dialog first
    assert.equal(mgr.confirmAndBeginToolsValidation().ok, false);

    // Open billable confirmation dialog -> cancel -> stays false & zero billable permission
    assert.equal(mgr.openBillableConfirm(), true);
    assert.equal(mgr.getSnapshot(snapOpts).pendingBillableConfirm, true);
    assert.equal(mgr.cancelBillableConfirm(), true);
    assert.equal(mgr.getSnapshot(snapOpts).pendingBillableConfirm, false);
    assert.equal(mgr.getSnapshot(snapOpts).allowBillableProbe, false);

    // Open dialog then switch provider -> dialog auto-closes AND key wipes
    assert.equal(mgr.openBillableConfirm(), true);
    mgr.selectProvider('deepseek');
    assert.equal(mgr.getSnapshot(snapOpts).pendingBillableConfirm, false);
    assert.equal(mgr.getSnapshot(snapOpts).hasApiKey, false);

    // Open dialog & confirm -> builds single allow_billable=true request and immediately resets consent flags
    mgr.setApiKey('phase2-offline-ds-key');
    assert.equal(mgr.openBillableConfirm(), true);
    const confirmed = mgr.confirmAndBeginToolsValidation();
    assert.equal(confirmed.ok, true);
    assert.equal(confirmed.request.check, 'tools');
    assert.equal(confirmed.request.allow_billable, true);
    assert.equal(mgr.getSnapshot(snapOpts).pendingBillableConfirm, false);
    assert.equal(mgr.getSnapshot(snapOpts).allowBillableProbe, false);
    assert.equal(mgr.getSnapshot(snapOpts).unifiedValidationStatus, 'checking');

    // Tools verified -> unified status becomes 'verified'; subsequent edit marks 'stale'
    mgr.applyValidationSuccess(
      confirmed.generation,
      'tools',
      {
        provider_id: 'deepseek',
        model_id: 'deepseek-flash',
        endpoint_kind: 'official',
        reasoning_effort: null,
        capabilities: { tool_calling: true, reasoning_options: ['off', 'low', 'high', 'max'] },
        connection: 'verified',
        tools: 'verified',
        reasoning_check: 'not_checked',
      },
      64
    );
    assert.equal(mgr.getSnapshot(snapOpts).unifiedValidationStatus, 'verified');

    mgr.setReasoningEffort('low');
    assert.equal(mgr.getSnapshot(snapOpts).unifiedValidationStatus, 'stale');
  });

  await test('MM-P2-FE-01.2 backend-matched URL normalization & provider+endpoint dual isolation', () => {
    // Matches agents/llm/providers/registry.py::_base_url()
    assert.equal(storage.normalizeLlmBaseUrl('https://api.deepseek.com/'), 'https://api.deepseek.com');
    assert.equal(storage.normalizeLlmBaseUrl('https://API.OPENAI.COM:443/v1/'), 'https://api.openai.com/v1');
    assert.equal(storage.normalizeLlmBaseUrl('https://gateway.example/v1/sub'), 'https://gateway.example/v1/sub');

    // Rejects HTTP, non-443 ports, localhost/IP, userinfo, query/fragment/percent/backslash/dot-segments
    assert.equal(storage.normalizeLlmBaseUrl('http://gateway.example/v1'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://localhost/v1'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://127.0.0.1/v1'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://gateway.example:8443/v1'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://user:pass@gateway.example/v1'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://gateway.example/v1?api_key=sk-secret'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://gateway.example/v1#frag'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://gateway.example/v1/../v2'), null);
    assert.equal(storage.normalizeLlmBaseUrl('https://gateway.example/%2e/v1'), null);

    // Dual-bound credential scopes strictly isolate providers & endpoints
    const ds = SAMPLE_CATALOG.providers[0];
    const custom = SAMPLE_CATALOG.providers[8];
    const sOfficial = storage.buildCredentialScope(ds, false, '');
    const sGwA = storage.buildCredentialScope(ds, true, 'https://gw-a.example/v1/');
    const sGwB = storage.buildCredentialScope(ds, true, 'https://gw-b.example/v1');
    const sCustomGwA = storage.buildCredentialScope(custom, true, 'https://gw-a.example/v1');

    assert.equal(sOfficial.scopeKey, 'deepseek::https://api.deepseek.com');
    assert.equal(sGwA.scopeKey, 'deepseek::https://gw-a.example/v1');
    assert.equal(sGwB.scopeKey, 'deepseek::https://gw-b.example/v1');
    assert.equal(sCustomGwA.scopeKey, 'custom::https://gw-a.example/v1');
    assert.equal(new Set([sOfficial.scopeKey, sGwA.scopeKey, sGwB.scopeKey, sCustomGwA.scopeKey]).size, 4);
  });

  await test('MM-P2-FE-01.2 ordinary preferences allowlist, catalog reconciliation & browser degradation', async () => {
    const dirty = {
      version: 1,
      lastProviderId: 'openai',
      apiKey: 'sk-must-be-stripped',
      providers: {
        openai: {
          modelId: 'gpt-4.1-mini',
          useCustomBaseUrl: false,
          customBaseUrl: 'https://evil.example/v1?token=sk-leak',
          reasoningEffort: 'high', // incompatible with gpt-4.1-mini!
          api_key: 'sk-also-stripped',
          allowCustomEndpoint: true,
        },
      },
    };
    const sanitized = storage.sanitizeStoredPreferences(dirty);
    assert.equal(JSON.stringify(sanitized).includes('sk-'), false);
    assert.equal(sanitized.providers.openai.customBaseUrl, null);
    assert.equal('allowCustomEndpoint' in sanitized.providers.openai, false);

    // Restore into state manager -> incompatible reasoningEffort resets to null, allowCustomEndpoint stays false, unverified!
    const mgr = new studio.LlmStudioStateManager();
    const browserAdapter = storage.createBrowserMemoryStorageAdapter({ disableLocalStorage: true });
    mgr.setStorageCapabilities(browserAdapter.getCapabilities());
    assert.equal(mgr.getSnapshot(snapOpts).storageCapabilities.securePersistenceAvailable, false);
    assert.equal(mgr.setRememberKeyPreference(true), false); // blocked when unavailable!

    mgr.loadStoredPreferences(sanitized);
    mgr.applyCatalogSuccess(mgr.beginCatalogLoad(), SAMPLE_CATALOG);
    const snap = mgr.getSnapshot(snapOpts);
    assert.equal(snap.selectedProviderId, 'openai');
    assert.equal(snap.modelId, 'gpt-4.1-mini');
    assert.equal(snap.reasoningEffort, null);
    assert.match(snap.storageNotice?.message ?? '', /已恢复为厂商默认/);
    assert.equal(snap.allowCustomEndpoint, false);
    assert.equal(snap.unifiedValidationStatus, 'unverified');

    // Browser adapter refuses persistent save honestly, while isolating session temp per scope
    const scopeDs = storage.buildCredentialScope(SAMPLE_CATALOG.providers[0], false, '');
    const scopeOa = storage.buildCredentialScope(SAMPLE_CATALOG.providers[1], false, '');
    const persistRes = await browserAdapter.savePersistentCredential(scopeDs, 'phase2-temp-ds');
    assert.equal(persistRes.status, 'unavailable');
    await browserAdapter.saveSessionCredential(scopeDs, 'phase2-temp-ds');
    assert.equal((await browserAdapter.inspectCredential(scopeDs)).status, 'found');
    assert.equal((await browserAdapter.inspectCredential(scopeOa)).status, 'not_found');
  });

  await test('MM-P2-FE-01.2 mock desktop storage lifecycle, decrypt/save failures, edit guard & async race isolation', async () => {
    const scopeDs = storage.buildCredentialScope(SAMPLE_CATALOG.providers[0], false, '');
    const scopeDsGwA = storage.buildCredentialScope(SAMPLE_CATALOG.providers[0], true, 'https://gw-a.example/v1');
    const scopeOa = storage.buildCredentialScope(SAMPLE_CATALOG.providers[1], false, '');

    const mock = storage.createMockSecureDesktopStorageAdapter({
      securePersistenceAvailable: true,
      initialPersistentCredentials: { [scopeDs.scopeKey]: 'phase2-key-ds' },
    });
    assert.equal(mock.adapter.getCapabilities().isSimulatedTestAdapter, true);
    assert.equal(mock.adapter.getCapabilities().securePersistenceAvailable, true);

    // Same provider, different endpoint strictly isolated
    assert.equal((await mock.adapter.inspectCredential(scopeDs)).status, 'found');
    assert.equal((await mock.adapter.inspectCredential(scopeDsGwA)).status, 'not_found');
    assert.equal((await mock.adapter.inspectCredential(scopeOa)).status, 'not_found');

    // Save failure & decrypt failure handled honestly
    mock.setFailSavePersistent(true);
    assert.equal((await mock.adapter.savePersistentCredential(scopeOa, 'phase2-key-oa')).status, 'save_failed');
    mock.setFailSavePersistent(false);
    assert.equal((await mock.adapter.savePersistentCredential(scopeOa, 'phase2-key-oa')).status, 'ok');

    mock.setFailDecryptScope(scopeOa.scopeKey, true);
    assert.equal((await mock.adapter.inspectCredential(scopeOa)).status, 'decrypt_failed');
    assert.equal((await mock.adapter.resolveCredential(scopeOa)).status, 'decrypt_failed');
    mock.setFailDecryptScope(scopeOa.scopeKey, false);

    // Async race guard + edit guard in LlmStudioStateManager
    const mgr = new studio.LlmStudioStateManager();
    mgr.setStorageCapabilities(mock.adapter.getCapabilities());
    mgr.applyCatalogSuccess(mgr.beginCatalogLoad(), SAMPLE_CATALOG); // starts on deepseek

    // Start async inspect for DeepSeek, then switch to OpenAI before response arrives -> late response discarded!
    const staleInspect = mgr.beginCredentialInspect();
    assert.equal(staleInspect.scope.scopeKey, scopeDs.scopeKey);
    mgr.selectProvider('openai');
    const appliedStale = mgr.applyCredentialInspectResult(staleInspect.generation, staleInspect.scope.scopeKey, {
      status: 'found',
      source: 'persistent_encrypted',
      hasSessionTemp: false,
      hasPersistent: true,
    });
    assert.equal(appliedStale, false);
    assert.equal(mgr.lateStorageResponsesDiscarded, 1);
    assert.equal(mgr.getSnapshot(snapOpts).credentialSource, 'none');

    // Fresh inspect for OpenAI succeeds
    const freshInspect = mgr.beginCredentialInspect();
    assert.equal(freshInspect.scope.scopeKey, scopeOa.scopeKey);
    assert.equal(
      mgr.applyCredentialInspectResult(freshInspect.generation, freshInspect.scope.scopeKey, {
        status: 'found',
        source: 'persistent_encrypted',
        hasSessionTemp: true,
        hasPersistent: true,
      }),
      true
    );
    assert.equal(mgr.getSnapshot(snapOpts).credentialSource, 'persistent_encrypted');
    assert.equal(mgr.getSnapshot(snapOpts).rememberKeyChecked, true);
    assert.equal(mgr.needsCredentialResolve(), true); // lazy decrypt until validate/launch!

    // Editing saved key invalidates validation, disables confirm until saved or cancelled, never leaks draft
    assert.equal(mgr.startEditingSavedKey(), true);
    assert.equal(mgr.getSnapshot(snapOpts).editingSavedKey, true);
    assert.equal(mgr.getSnapshot(snapOpts).canConfirm, false);
    mgr.setDraftApiKey('phase2-replacement-secret');
    assert.equal(JSON.stringify(mgr.getSnapshot(snapOpts)).includes('phase2-replacement-secret'), false);
    mgr.cancelEditingSavedKey();
    assert.equal(mgr.getSnapshot(snapOpts).credentialSource, 'persistent_encrypted');
    assert.equal(mgr.getSnapshot(snapOpts).canConfirm, true);

    // Clear single vs clear all
    await mock.adapter.deleteCredential(scopeDs);
    assert.equal((await mock.adapter.inspectCredential(scopeDs)).status, 'not_found');
    assert.equal((await mock.adapter.inspectCredential(scopeOa)).status, 'found');
    await mock.adapter.clearAllCredentials();
    assert.equal((await mock.adapter.getCredentialCounts()).persistentCount, 0);
    assert.equal((await mock.adapter.getCredentialCounts()).sessionTempCount, 0);
  });

  await test('SEC-01 saved replies cannot survive a new mutation and resolved keys are released', () => {
    const mgr = new studio.LlmStudioStateManager();
    mgr.applyCatalogSuccess(mgr.beginCatalogLoad(), SAMPLE_CATALOG);
    const lookup = mgr.beginCredentialInspect();
    mgr.setCredentialMutationBusy(true);
    assert.equal(mgr.hydrateResolvedApiKey(lookup.generation, lookup.scope.scopeKey,
      'persistent_encrypted', 'matrix-test-resolved-key'), false);
    mgr.setCredentialMutationBusy(false);
    const current = mgr.beginCredentialInspect();
    assert.equal(mgr.hydrateResolvedApiKey(current.generation, current.scope.scopeKey,
      'persistent_encrypted', 'matrix-test-resolved-key'), true);
    assert.equal(mgr.getPrivateApiKeyForScope(), 'matrix-test-resolved-key');
    mgr.releaseResolvedKey();
    assert.equal(mgr.getPrivateApiKeyForScope(), null);
    assert.equal(mgr.needsCredentialResolve(), true);
  });

  await test('RC1 coalesces overlapping session closes and allows a retry after failure', async () => {
    const originalFetch = globalThis.fetch;
    const pending = [];
    globalThis.fetch = (endpoint, request) => new Promise((resolve) => {
      assert.equal(request.method, 'DELETE');
      assert.equal(request.keepalive, true);
      pending.push({ endpoint, resolve });
    });
    try {
      const game = { game_id: 'test-game', lifecycle_id: 'life-a' };
      const first = api.closeRealGameSession(game);
      const duplicate = api.closeRealGameSession(game);
      const other = api.closeRealGameSession({ ...game, lifecycle_id: 'life-b' });
      const issued = pending.length;
      for (const request of pending) request.resolve(new Response(null, { status: 503 }));
      await Promise.all([first, duplicate, other]);
      assert.equal(issued, 2);
      assert.equal(first, duplicate);
      const retry = api.closeRealGameSession(game);
      assert.equal(pending.length, 3);
      pending.at(-1).resolve(new Response(null, { status: 204 }));
      assert.equal((await retry).ok, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  console.log(`\nALL ${passed} FRONTEND UNIT TESTS PASSED.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
