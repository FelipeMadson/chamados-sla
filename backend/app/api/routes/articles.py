from fastapi import APIRouter, Query

from ...db import DB
from ...models import Article
from ...schemas import ArticleView
from ...security import Agent
from ...services.suggestions import search_articles

router = APIRouter()


@router.get("/articles", response_model=list[ArticleView])
def articles(
    db: DB, user: Agent, q: str = Query(min_length=1, max_length=160)
) -> list[Article]:
    return search_articles(db, q, 20)
