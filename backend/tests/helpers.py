from fastapi.testclient import TestClient


def create_ticket(
    client: TestClient, headers: dict[str, str], title: str = "VPN"
) -> str:
    response = client.post(
        "/api/v1/tickets",
        headers=headers,
        json={
            "title": title,
            "description": "Detalhes do chamado",
            "priority": "alta",
        },
    )
    assert response.status_code == 201, response.text
    ticket_id: str = response.json()["id"]
    return f"/api/v1/tickets/{ticket_id}"
