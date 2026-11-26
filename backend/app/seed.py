from datetime import UTC, datetime, timedelta
from uuid import NAMESPACE_URL, uuid5

from argon2 import PasswordHasher
from sqlalchemy import create_engine, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .config import Settings
from .models import Article, Event, Ticket, User
from .services.sla import HOURS

ARTICLES = [
    ("VPN", "Rede", "reconecte a VPN e confirme o perfil de acesso no portal interno."),
    (
        "Impressora offline",
        "Equipamentos",
        "confira a fila e selecione novamente a impressora do setor.",
    ),
    (
        "Redefinição de senha",
        "Acesso",
        "abra o portal interno e selecione Recuperar acesso.",
    ),
    (
        "Segundo fator",
        "Acesso",
        "procure a equipe de suporte para validar o dispositivo cadastrado.",
    ),
    (
        "Licença de software",
        "Aplicativos",
        "informe o aplicativo, a equipe e a justificativa de uso.",
    ),
    (
        "Compartilhamento de arquivos",
        "Colaboração",
        "valide o grupo autorizado antes de compartilhar a pasta.",
    ),
    (
        "Monitor sem imagem",
        "Equipamentos",
        "confira a fonte de entrada selecionada e o cabo conectado.",
    ),
    (
        "Wi-Fi corporativo",
        "Rede",
        "esqueça a rede e refaça a conexão pelo perfil corporativo.",
    ),
]

# (slug, title, description, priority, hours since opened, status)
TICKETS = [
    (
        "estourado-vpn",
        "VPN indisponível para o financeiro",
        (
            "Desde o início da manhã a equipe do financeiro não conecta à VPN; "
            "o cliente mostra tempo esgotado na autenticação."
        ),
        "alta",
        5,
        "aberto",
    ),
    (
        "risco-alta",
        "Impressora do setor fora da rede",
        (
            "A impressora do 2º andar some da lista de dispositivos após reiniciar "
            "e os trabalhos ficam presos na fila."
        ),
        "alta",
        3.4,
        "aberto",
    ),
    (
        "risco-media",
        "Licença de software pendente",
        (
            "Nova analista precisa do editor de planilhas licenciado para fechar "
            "o relatório mensal."
        ),
        "media",
        19,
        "aberto",
    ),
    (
        "no-prazo",
        "Monitor sem imagem na recepção",
        (
            "O monitor liga, mas exibe a mensagem de sem sinal; o cabo já foi "
            "trocado de porta."
        ),
        "baixa",
        2,
        "aberto",
    ),
]


def seed_tickets(db: Session, now: datetime) -> None:
    owner = db.scalar(select(User.id).where(User.login == "solicitante.demo"))
    if owner is None:
        return
    for slug, title, description, priority, age, status in TICKETS:
        opened = now - timedelta(hours=age)
        ticket_id = uuid5(NAMESPACE_URL, f"chamados-sla/demo/{slug}")
        values = {
            "created": opened,
            "deadline": opened + timedelta(hours=HOURS[priority]),
            "description": description,
        }
        db.execute(
            insert(Ticket)
            .values(
                id=ticket_id,
                owner=owner,
                title=title,
                priority=priority,
                status=status,
                **values,
            )
            .on_conflict_do_update(index_elements=[Ticket.id], set_=values)
        )
        if db.scalar(select(Event.id).where(Event.ticket == ticket_id)) is None:
            db.add(
                Event(ticket=ticket_id, actor=owner, kind="aberto", at=opened, data={})
            )


def main() -> None:
    config = Settings()  # type: ignore[call-arg]
    credentials = [
        ("solicitante.demo", "solicitante", config.demo_requester_password),
        ("atendente.demo", "atendente", config.demo_agent_password),
    ]
    engine = create_engine(config.database_url, hide_parameters=True)
    hasher = PasswordHasher()
    with Session(engine) as db, db.begin():
        for login, role, secret in credentials:
            if not secret or not 12 <= len(secret.get_secret_value()) <= 128:
                raise SystemExit("Defina senhas de demo entre 12 e 128 caracteres")
            db.execute(
                insert(User)
                .values(
                    login=login,
                    role=role,
                    password=hasher.hash(secret.get_secret_value()),
                )
                .on_conflict_do_nothing(index_elements=[User.login])
            )
        for index, (title, category, body) in enumerate(ARTICLES, 1):
            db.execute(
                insert(Article)
                .values(
                    id=index,
                    title=title,
                    category=category,
                    body=body,
                )
                .on_conflict_do_update(
                    index_elements=[Article.id],
                    set_={"title": title, "category": category, "body": body},
                )
            )
        seed_tickets(db, datetime.now(UTC))
    engine.dispose()


if __name__ == "__main__":
    main()
