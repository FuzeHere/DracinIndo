"""
Compatibility alias module for API.nartodrama
"""
from API.nartodrama import (
    getOngoing,
    getGenreList,
    getGenreAnime,
    getEpisodes,
    getDownload,
    searchAnime
)

__all__ = [
    'getOngoing',
    'getGenreList',
    'getGenreAnime',
    'getEpisodes',
    'getDownload',
    'searchAnime'
]
