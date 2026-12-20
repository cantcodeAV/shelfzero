"""Test helpers: nobody can take a farmer's crop without the farmer's yes."""
from datetime import datetime, timedelta, timezone


def farmer_says_yes(client, h_group, h_farmer, lot_id: str, qty: float) -> str:
    """The group asks for the crop and the farmer agrees. Returns the pickup request id."""
    ask = client.post("/api/collection-requests", headers=h_group, json={"lot_id": lot_id, "requested_qty_q": qty})
    assert ask.status_code == 201 and ask.json()["status"] == "OFFERED", ask.text
    rid = ask.json()["request_id"]
    yes = client.post(f"/api/lots/{lot_id}/parts/pickup:{rid}/answer", headers=h_farmer, json={"yes": True})
    assert yes.status_code == 200, yes.text
    return rid


def from_now(days: int = 1, hours: int = 0) -> str:
    """A time after now, so trucks in tests have never left already."""
    return (datetime.now(timezone.utc) + timedelta(days=days, hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
