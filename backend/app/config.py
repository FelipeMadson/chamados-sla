from ipaddress import ip_network
from typing import Annotated

from fastapi import Depends, Request
from pydantic import AnyHttpUrl, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", extra="ignore", env_ignore_empty=True
    )
    database_url: str
    jwt_secret: SecretStr
    cors_origins: list[str] = []
    forwarded_allow_ips: str = "127.0.0.1"
    llm_api_key: SecretStr | None = None
    llm_model: str = ""
    demo_logins: list[str] = ["solicitante.demo", "atendente.demo"]
    webhook_url: AnyHttpUrl | None = None
    webhook_secret: SecretStr | None = None
    demo_requester_password: SecretStr | None = None
    demo_agent_password: SecretStr | None = None

    @model_validator(mode="after")
    def validate_configuration(self) -> "Settings":
        if len(self.jwt_secret.get_secret_value().encode()) < 32:
            raise ValueError("JWT_SECRET deve ter pelo menos 32 bytes")
        if "*" in self.cors_origins or "null" in self.cors_origins:
            raise ValueError("CORS_ORIGINS exige origens explícitas")
        if self.webhook_url and (
            self.webhook_url.scheme != "https"
            and self.webhook_url.host not in {"localhost", "127.0.0.1", "n8n"}
        ):
            raise ValueError("WEBHOOK_URL exige https (exceto localhost/127.0.0.1/n8n)")
        if self.webhook_url and (
            not self.webhook_secret
            or len(self.webhook_secret.get_secret_value().encode()) < 32
        ):
            raise ValueError("WEBHOOK_SECRET deve ter pelo menos 32 bytes")
        for address in self.forwarded_allow_ips.split(","):
            if address.strip():
                network = ip_network(address.strip())
                if network.prefixlen == 0:
                    raise ValueError(
                        "FORWARDED_ALLOW_IPS exige endereços ou redes específicas"
                    )
        return self


def get_settings(request: Request) -> Settings:
    config: Settings = request.app.state.settings
    return config


Config = Annotated[Settings, Depends(get_settings)]
