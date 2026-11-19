"""Competitions we cover, keyed by FotMob league id."""
from dataclasses import dataclass

FIRST_SEASON = 2016  # 2016/2017


@dataclass(frozen=True)
class Competition:
    id: int
    name: str
    kind: str              # league | cup | uefa
    country: str | None    # None for UEFA
    league_for_teams: int | None = None  # cups: the top flight whose clubs we care about
    first_season: int = FIRST_SEASON


COMPETITIONS = [
    Competition(47, "Premier League", "league", "ENG"),
    Competition(87, "LaLiga", "league", "ESP"),
    Competition(55, "Serie A", "league", "ITA"),
    Competition(54, "Bundesliga", "league", "GER"),
    Competition(53, "Ligue 1", "league", "FRA"),
    Competition(42, "Champions League", "uefa", None),
    Competition(73, "Europa League", "uefa", None),
    Competition(10216, "Conference League", "uefa", None, first_season=2021),
    Competition(132, "FA Cup", "cup", "ENG", 47),
    Competition(133, "EFL Cup", "cup", "ENG", 47),
    Competition(138, "Copa del Rey", "cup", "ESP", 87),
    Competition(141, "Coppa Italia", "cup", "ITA", 55),
    Competition(209, "DFB Pokal", "cup", "GER", 54),
    Competition(134, "Coupe de France", "cup", "FRA", 53),
]
BY_ID = {c.id: c for c in COMPETITIONS}


def season_label(start_year: int) -> str:
    return f"{start_year}/{start_year + 1}"


def seasons_for(comp: Competition, current_start_year: int) -> list[str]:
    return [season_label(y) for y in range(comp.first_season, current_start_year + 1)]
