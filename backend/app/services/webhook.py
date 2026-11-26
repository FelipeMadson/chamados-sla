import hashlib
import hmac
import json
import logging
from datetime import UTC, datetime
from uuid import UUID

import httpx

from ..config import Settings

logger = logging.getLogger(__name__)


def signed_payload(
    data: dict[str, str], timestamp: int, key: str
) -> tuple[bytes, dict[str, str]]:
    body = json.dumps(data, separators=(",", ":")).encode()
    digest = hmac.new(
        key.encode(), str(timestamp).encode() + b"." + body, hashlib.sha256
    )
    return body, {
        "Content-Type": "application/json",
        "X-SLA-Timestamp": str(timestamp),
        "X-SLA-Signature": f"sha256={digest.hexdigest()}",
    }


def notify(config: Settings, ticket_id: UUID, closed: datetime) -> None:
    if config.webhook_url is None or config.webhook_secret is None:
        return
    body, headers = signed_payload(
        {
            "event": "chamado.encerrado",
            "ticket_id": str(ticket_id),
            "closed_at": closed.isoformat(),
        },
        int(datetime.now(UTC).timestamp()),
        config.webhook_secret.get_secret_value(),
    )
    try:
        httpx.post(
            str(config.webhook_url),
            content=body,
            headers=headers,
            timeout=2,
            follow_redirects=False,
        ).raise_for_status()
    except httpx.HTTPError:
        logger.warning("Falha na entrega do webhook de encerramento")
