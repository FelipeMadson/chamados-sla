from argon2 import PasswordHasher
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from .models import Article, User
from .services import Settings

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
                    body=f"Exemplo fictício: {body}",
                )
                .on_conflict_do_nothing(index_elements=[Article.id])
            )
    engine.dispose()


if __name__ == "__main__":
    main()
