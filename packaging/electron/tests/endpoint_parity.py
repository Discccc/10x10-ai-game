"""Compare desktop scope validation with the frozen Python Provider registry."""
import json
from pathlib import Path
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from agents.llm.providers.registry import PROVIDERS, _base_url, resolve_endpoint
from agents.llm.providers.contracts import ProviderError


def normalize(value):
    try:
        return _base_url(value)
    except ProviderError:
        return None


def accepts(provider, endpoint):
    if endpoint is None:
        return False
    try:
        resolve_endpoint(provider, endpoint, True)
        return True
    except ProviderError:
        return False


cases = [(provider, spec.default_base_url) for provider, spec in PROVIDERS.items()]
cases += [
    ("deepseek", value)
    for value in (
        "HTTPS://API.Example.COM:443/v1/", "https://api.example.com/v1",
        "https://api.example.com/v2", "https://api.deepseek.com/v1",
        "https://api.example.com/", "https://a.example/a._-~/v1",
        "https://api.example.com/v1//", "https://[::1]/v1", "https://localhost/v1",
        "https://127.0.0.1/v1", "https://api.example.com:0443/v1",
        "https://api.example.com:444/v1", "https://api.example.com:4430/v1",
        "https://api.example.com:/v1", "https://api.example.com./v1",
        "https://user@api.example.com/v1", "https://api.example.com/v1?flag",
        "https://api.example.com/v1#fragment", "https://api.example.com/v1%2f",
        "https://api.example.com/v1\\data", "https://api.example.com/../v1",
        "https://api.example.com/./v1", "http://api.example.com/v1",
        " https://api.example.com/v1", "https://api.example.com/v1\n",
        "https://网关.example/v1", "https://api.example.com/" + "x" * 512,
    )
]
cases += [
    ("qwen", "https://space.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"),
    ("deepseek", "https://space.cn-beijing.maas.aliyuncs.com/compatible-mode/v1"),
    ("custom", "https://api.openai.com/v1"), ("kimi", "https://api.moonshot.ai/v1"),
    ("openai", "https://api.moonshot.ai/v1"), ("invalid", "https://gateway.example/v1"),
]
script = """
const fs = require('node:fs');
const { normalizeEndpoint, validateScope } = require('./packaging/electron/storage-validation');
const cases = JSON.parse(fs.readFileSync(0, 'utf8'));
const found = cases.map(([providerId, value]) => {
  const endpoint = normalizeEndpoint(value);
  return [endpoint, Boolean(endpoint && validateScope({
    providerId, normalizedEndpoint: endpoint, endpointKind: 'custom',
    scopeKey: providerId + '::' + endpoint,
  }))];
});
process.stdout.write(JSON.stringify(found));
"""
result = subprocess.run(["node", "-e", script], cwd=ROOT, input=json.dumps(cases),
                        encoding="utf-8", capture_output=True, check=True)
for case, actual in zip(cases, json.loads(result.stdout), strict=True):
    provider, value = case
    normalized = normalize(value)
    assert actual == [normalized, accepts(provider, normalized)], case
print(f"{len(cases)} desktop and Python endpoint vectors matched")
