import requests
import json

BASE_URL = "https://redmi.nunodrama.my.id"
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
}

PROVIDERS = [
    {"id": "dramabox", "name": "DramaBox"},
    {"id": "reelshortv2", "name": "ReelShort"},
    {"id": "netshort", "name": "NetShort"},
    {"id": "nunodrama", "name": "NunoDrama"},
    {"id": "shortmax_v2", "name": "ShortMax"},
    {"id": "wetv", "name": "WeTV"},
    {"id": "melolo", "name": "MeloLo"},
    {"id": "animex", "name": "AnimeX"}
]


def fetch_provider_ongoing(provider="dramabox", page=1):
    """Fetch drama catalog for specified provider from NunoDrama REST API."""
    url = f"{BASE_URL}/api/{provider}/foryou"
    params = {"page": page}
    try:
        r = requests.get(url, params=params, headers=HEADERS, timeout=20)
        data = r.json()
        items = []

        if provider == "dramabox":
            books = data.get("books", [])
            for b in books:
                items.append({
                    "id": b.get("bookId"),
                    "book_id": b.get("bookId"),
                    "provider": provider,
                    "title": b.get("bookName") or b.get("title", "DramaBox"),
                    "img": b.get("cover") or b.get("coverW", ""),
                    "eps": f"{b.get('chapterCount', 'Full')} Eps" if b.get("chapterCount") else "Full",
                    "url": f"provider:{provider}:book_id:{b.get('bookId')}"
                })

        elif provider == "reelshortv2":
            books = data.get("books", [])
            for b in books:
                items.append({
                    "id": b.get("book_id") or b.get("bookId"),
                    "book_id": b.get("book_id") or b.get("bookId"),
                    "provider": provider,
                    "title": b.get("book_title") or b.get("title", "ReelShort"),
                    "img": b.get("book_pic") or b.get("cover", ""),
                    "eps": f"{b.get('chapter_count', 'Full')} Eps" if b.get("chapter_count") else "Full",
                    "url": f"provider:{provider}:book_id:{b.get('book_id') or b.get('bookId')}"
                })

        elif provider == "netshort":
            books = data.get("dataList") or data.get("data") or []
            if isinstance(books, list):
                for b in books:
                    items.append({
                        "id": b.get("bookId") or b.get("id"),
                        "book_id": b.get("bookId") or b.get("id"),
                        "provider": provider,
                        "title": b.get("bookName") or b.get("title", "NetShort"),
                        "img": b.get("cover", ""),
                        "eps": f"{b.get('num_videos', 'Full')} Eps" if b.get("num_videos") else "Full",
                        "url": f"provider:{provider}:book_id:{b.get('bookId') or b.get('id')}"
                    })

        elif provider == "wetv":
            books = data.get("data", [])
            if isinstance(books, list):
                for b in books:
                    items.append({
                        "id": b.get("bookId"),
                        "book_id": b.get("bookId"),
                        "provider": provider,
                        "title": b.get("bookName") or b.get("title", "WeTV"),
                        "img": b.get("cover_h") or b.get("cover", ""),
                        "eps": f"{b.get('num_videos', 'Series')} Eps" if b.get("num_videos") else "Series",
                        "url": f"provider:{provider}:book_id:{b.get('bookId')}"
                    })

        else:
            books = data.get("data", [])
            if isinstance(books, list):
                for b in books:
                    b_id = b.get("bookId") or b.get("book_id") or b.get("id")
                    items.append({
                        "id": b_id,
                        "book_id": b_id,
                        "provider": provider,
                        "title": b.get("title") or b.get("bookName") or b.get("book_title", "Drama"),
                        "img": b.get("cover") or b.get("image", ""),
                        "eps": "Full",
                        "url": f"provider:{provider}:book_id:{b_id}"
                    })

        return items
    except Exception as e:
        print(f"NunoDrama API error ({provider}): {e}")
        return []


def search_provider_dramas(query, provider="dramabox"):
    """Search dramas for specified provider via NunoDrama REST API."""
    if not query:
        return []
    url = f"{BASE_URL}/api/{provider}/search"
    param_key = "keyword"
    if provider == "reelshortv2":
        param_key = "word"
    elif provider == "wetv":
        param_key = "query"

    try:
        r = requests.get(url, params={param_key: query}, headers=HEADERS, timeout=10)
        data = r.json()
        items = []

        books = data.get("books") or data.get("dataList") or data.get("data") or []
        if isinstance(books, list):
            for b in books:
                b_id = b.get("bookId") or b.get("book_id") or b.get("id")
                items.append({
                    "id": b_id,
                    "book_id": b_id,
                    "provider": provider,
                    "title": b.get("bookName") or b.get("book_title") or b.get("title", "Drama"),
                    "img": b.get("cover") or b.get("book_pic") or b.get("cover_h", ""),
                    "eps": "Full",
                    "url": f"provider:{provider}:book_id:{b_id}"
                })
        return items
    except Exception as e:
        print(f"NunoDrama search error ({provider}): {e}")
        return []
