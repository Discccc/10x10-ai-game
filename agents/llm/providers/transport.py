"""Single-attempt synchronous HTTPS transport with sanitized failures."""
import ipaddress
import json
import socket

import httpx

from .contracts import ProviderConfig, ProviderError, RequestControl


MAX_RESPONSE_BYTES = 1024 * 1024
_STATUS_CODES = {
    400: "provider_request_rejected", 401: "provider_auth_failed",
    402: "provider_quota_exceeded", 403: "provider_permission_denied",
    404: "provider_model_not_found", 405: "provider_request_rejected",
    408: "provider_timeout", 422: "provider_request_rejected",
    429: "provider_rate_limited",
}


def _public_address(host: str) -> str:
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ips = [ipaddress.ip_address(item[4][0]) for item in addresses]
    # Reject mixed public and nonpublic answers. Pin the address actually used for TLS.
    if not ips or any(not ip.is_global or ip.is_multicast or ip.is_reserved or
                      getattr(ip, "ipv4_mapped", None) is not None or
                      getattr(ip, "sixtofour", None) is not None or
                      getattr(ip, "teredo", None) is not None for ip in ips):
        raise ProviderError("endpoint_not_public")
    return str(ips[0])


def _status_error(status: int) -> str:
    if 300 <= status < 400:
        return "provider_redirect_blocked"
    if status >= 500:
        return "provider_unavailable"
    return _STATUS_CODES.get(status, "provider_request_rejected")


def _read_body(response: httpx.Response, control: RequestControl, maximum: int) -> bytearray:
    payload = bytearray()
    for chunk in response.iter_bytes():
        control.remaining()
        if len(payload) + len(chunk) > maximum:
            raise ValueError("response too large")
        payload.extend(chunk)
    return payload


def _openai_quota_error(response: httpx.Response, control: RequestControl) -> bool:
    try:
        document = json.loads(_read_body(response, control, 16_384))
    except (ValueError, RecursionError):
        return False
    error = document.get("error") if isinstance(document, dict) else None
    return isinstance(error, dict) and error.get("code") == "insufficient_quota"


def request_json(
    config: ProviderConfig,
    method: str,
    path: str,
    headers: dict[str, str],
    body: dict | None,
    control: RequestControl,
    transport: httpx.BaseTransport | None,
) -> dict:
    control.remaining()
    url = httpx.URL(f"{config.base_url}/{path}")
    extensions = {}
    try:
        if config.endpoint_kind == "custom":
            host = url.raw_host.decode("ascii")
            url = url.copy_with(host=_public_address(host))
            headers = {**headers, "Host": host}
            extensions["sni_hostname"] = host

        connection = httpx.HTTPTransport(retries=0, trust_env=False) if transport is None else transport
        with httpx.Client(transport=connection, trust_env=False, follow_redirects=False) as client:
            timeout = min(config.timeout, control.remaining())
            with client.stream(method, url, headers=headers, json=body,
                               timeout=timeout, extensions=extensions) as response:
                control.remaining()
                if not response.is_success:
                    code = _status_error(response.status_code)
                    if method == "GET" and response.status_code in (404, 405, 501) and path == "models":
                        code = "provider_probe_unsupported"
                    if (config.provider_id == "openai" and response.status_code == 429
                            and _openai_quota_error(response, control)):
                        code = "provider_quota_exceeded"
                    raise ProviderError(code)

                result = json.loads(_read_body(response, control, MAX_RESPONSE_BYTES))
                if type(result) is not dict:
                    raise ProviderError("provider_invalid_response")
                control.remaining()
                return result
    except httpx.TimeoutException:
        error = "provider_timeout"
    except (httpx.RequestError, OSError):
        error = "provider_connection_failed"
    except (ValueError, RecursionError):
        error = "provider_invalid_response"
    raise ProviderError(error) from None
