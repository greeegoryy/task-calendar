from typing import Literal

from fastapi import Request

Language = Literal["en", "pl"]


def request_language(request: Request) -> Language:
    """Prefer the load balancer's country. Use the first device locale off GKE."""
    region = request.headers.get("x-client-region", "").strip().upper()
    if region and region != "ZZ":
        return "pl" if region == "PL" else "en"

    locale = request.headers.get("accept-language", "").split(",")[0].split(";")[0]
    parts = locale.strip().lower().split("-")
    # A language tag can include a script before the region (e.g. en-Latn-PL).
    if len(parts) > 1 and len(parts[1]) == 4:
        parts.pop(1)
    if len(parts) > 1 and len(parts[1]) in (2, 3):
        return "pl" if parts[1] == "pl" else "en"
    return "pl" if parts[0] == "pl" else "en"
