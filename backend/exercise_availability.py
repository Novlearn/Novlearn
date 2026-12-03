"""Eligibility for student readers using the server's validated DB environment."""
from typing import Any

from config import settings

def available_exercises(client: Any, columns: str) -> Any:
    if settings.app_env in {"development", "test", "staging"}:
        return (
            client.table("exercises")
            .select(f"{columns},playable:exercise_versions!exercise_versions_exercise_id_fkey!inner()")
            .filter("catalog_id", "not.is", "null")
            .filter("admin_archived_at", "is", "null")
            .in_("playable.editorial_status", ["ready", "published"])
        )
    return (
        client.table("exercises")
        .select(columns)
        .filter("catalog_id", "not.is", "null")
        .filter("active_version_id", "not.is", "null")
        .filter("admin_archived_at", "is", "null")
    )
