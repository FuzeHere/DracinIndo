import requests
from bs4 import BeautifulSoup
import re
import json

HOST = "https://narto-drama.com"
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
}


def _extract_dramas_from_soup(soup, seen_urls=None):
    """Helper to extract drama items from BeautifulSoup object."""
    if seen_urls is None:
        seen_urls = set()
    results = []

    links = soup.find_all('a', href=re.compile(r'/detail/watch/'))
    for a in links:
        href = a['href']
        if href.startswith('/'):
            href = HOST + href
        if href in seen_urls:
            continue
        seen_urls.add(href)

        title = a.text.strip()
        if title.startswith("Buka "):
            title = title[5:].strip()
        if not title or title.lower() in ['halaman detail', 'beranda', 'next', 'refresh', 'peta situs', 'peta situs xml']:
            continue

        # Attempt to locate image thumbnail
        img = ""
        parent = a.parent
        img_tag = parent.find('img') if parent else None
        if not img_tag and parent and parent.parent:
            img_tag = parent.parent.find('img')
        if img_tag:
            img = img_tag.get('src', '')
            if img and not img.startswith('http'):
                img = HOST + img

        results.append({
            "title": title,
            "eps": "Full",
            "img": img,
            "hari": "Drama",
            "url": href
        })

    return results


def getOngoing(next_page=1):
    """Fetch latest, featured, movies & series from narto-drama.com."""
    seen_urls = set()
    results = []

    urls_to_fetch = [
        f"{HOST}/?lang=id-ID&page={next_page}",
    ]
    if next_page == 1:
        urls_to_fetch.extend([
            f"{HOST}/featured?lang=id-ID",
            f"{HOST}/?lang=id-ID&type=movie-series",
            f"{HOST}/?lang=id-ID&type=anime"
        ])

    for url in urls_to_fetch:
        try:
            r = requests.get(url, headers=HEADERS, timeout=8)
            soup = BeautifulSoup(r.text, 'html.parser')
            items = _extract_dramas_from_soup(soup, seen_urls)
            results.extend(items)
        except Exception as e:
            print(f"Error fetching {url}: {e}")

    return results


def getGenreList():
    """Fetch list of genres and tags."""
    url = f"{HOST}/?lang=id-ID"
    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'html.parser')
    except Exception as e:
        print(f"Error fetching genre list: {e}")
        return {}

    genres = {}
    for a in soup.find_all('a', href=re.compile(r'/(tag|genre)/')):
        name = a.text.strip()
        if name.startswith('#'):
            name = name[1:].strip()
        href = a['href']
        if href.startswith('/'):
            href = HOST + href
        if name and name not in genres:
            genres[name] = href

    return genres


def getGenreAnime(genre_path):
    """Fetch dramas under a specific genre or tag URL."""
    url = genre_path if genre_path.startswith("http") else HOST + genre_path
    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'html.parser')
        return _extract_dramas_from_soup(soup)
    except Exception as e:
        print(f"Error fetching genre dramas: {e}")
        return []


def getEpisodes(url):
    """Fetch detail info, cover image, and episode list for a drama."""
    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'html.parser')
    except Exception as e:
        print(f"Error fetching episodes for {url}: {e}")
        return {'title': 'Drama', 'cover': '', 'sinopsis': '', 'info': '', 'episodes': [], 'recommend': []}

    title = soup.title.string.replace("- Streaming Gratis", "").strip() if soup.title else "Drama"

    # Meta description as synopsis fallback
    meta_desc = soup.find('meta', {'name': 'description'})
    sinopsis = meta_desc['content'] if meta_desc else ""

    # Cover image extraction
    cover = ""
    og_img = soup.find('meta', property='og:image') or soup.find('meta', attrs={'name': 'twitter:image'})
    if og_img and og_img.get('content'):
        cover = og_img['content']
        if cover.startswith('/'):
            cover = HOST + cover

    episodes = []

    # Extract episode data embedded in JavaScript (episodeItemsRaw)
    script_tags = soup.find_all('script')
    for s in script_tags:
        if s.string and 'episodeItemsRaw' in s.string:
            match = re.search(r'episodeItemsRaw\s*=\s*(\[.*?\]);', s.string, re.DOTALL)
            if match:
                try:
                    ep_data = json.loads(match.group(1))
                    for item in ep_data:
                        ep_num = item.get('route_episode_number') or item.get('number') or ''
                        ep_title = f"Episode {ep_num}" if ep_num else item.get('title', 'Episode')
                        ep_url = item.get('watch_url') or url
                        
                        if not cover and item.get('thumb_url'):
                            thumb = item.get('thumb_url')
                            cover = HOST + thumb if thumb.startswith('/') else thumb
                            
                        episodes.append({
                            "title": ep_title,
                            "url": ep_url,
                            "date": ""
                        })
                except Exception as json_err:
                    print(f"JSON parse error: {json_err}")

    # Fallback if script extraction didn't yield episodes
    if not episodes:
        seen_ep = set()
        for a in soup.find_all('a', href=re.compile(r'/detail/watch/.*?/\d+')):
            href = a['href']
            if href.startswith('/'):
                href = HOST + href
            if href in seen_ep:
                continue
            seen_ep.add(href)
            ep_title = a.text.strip()
            episodes.append({
                "title": ep_title if ep_title else "Episode",
                "url": href,
                "date": ""
            })

    # Fallback image search in document tags if cover still empty
    if not cover:
        img_tag = soup.find('img', src=re.compile(r'/assets/poster/')) or soup.find('img')
        if img_tag and img_tag.get('src'):
            src = img_tag['src']
            cover = HOST + src if src.startswith('/') else src

    info = f"Judul: {title}\nGenre: Short Drama\nStatus: Completed\nDurasi: ~2-5 min"

    return {
        "title": title,
        "cover": cover,
        "sinopsis": sinopsis,
        "info": info,
        "episodes": episodes,
        "recommend": []
    }


def getDownload(url):
    """Extract direct video stream URLs for an episode."""
    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'html.parser')
    except Exception as e:
        print(f"Error fetching download/stream links for {url}: {e}")
        return {}

    ret = {}

    for s in soup.find_all('script'):
        if s.string and 'episodeItemsRaw' in s.string:
            match = re.search(r'episodeItemsRaw\s*=\s*(\[.*?\]);', s.string, re.DOTALL)
            if match:
                try:
                    episodes_data = json.loads(match.group(1))
                    target_ep_num = 1
                    ep_num_match = re.search(r'/(\d+)(?:\?|$)', url)
                    if ep_num_match:
                        target_ep_num = int(ep_num_match.group(1))

                    matched_ep = None
                    for ep in episodes_data:
                        if ep.get('route_episode_number') == target_ep_num or ep.get('number') == target_ep_num:
                            matched_ep = ep
                            break
                    if not matched_ep and episodes_data:
                        matched_ep = episodes_data[0]

                    if matched_ep:
                        multi_res = matched_ep.get('multi_resolutions') or []
                        for mr in multi_res:
                            label = mr.get('label', 'HD')
                            st_url = mr.get('stream_url')
                            if st_url:
                                ret[label] = st_url

                        direct = matched_ep.get('direct_play_url') or matched_ep.get('play_url')
                        if direct:
                            if not ret:
                                ret["720p (HD)"] = direct
                            elif "720p (HD)" not in ret:
                                ret["Default Stream"] = direct
                except Exception as e:
                    print("Download parse error:", e)

    # Fallback to general video source tags if any
    if not ret:
        for video in soup.find_all('video'):
            src = video.get('src')
            if src:
                ret["720p (HD)"] = src if src.startswith('http') else HOST + src

    return ret


def searchAnime(title):
    """Search drama titles on narto-drama.com."""
    url = f"{HOST}/?lang=id-ID&q={requests.utils.quote(title)}"
    data = []
    seen_urls = set()

    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        soup = BeautifulSoup(r.text, 'html.parser')

        links = soup.find_all('a', href=re.compile(r'/detail/watch/'))
        for a in links:
            href = a['href']
            if href.startswith('/'):
                href = HOST + href
            if href in seen_urls:
                continue
            seen_urls.add(href)

            t_text = a.text.strip()
            if t_text.startswith("Buka "):
                t_text = t_text[5:].strip()
            if not t_text or t_text.lower() in ['halaman detail', 'beranda', 'next']:
                continue

            img = ""
            parent = a.parent
            img_tag = parent.find('img') if parent else None
            if not img_tag and parent and parent.parent:
                img_tag = parent.parent.find('img')
            if img_tag:
                img = img_tag.get('src', '')
                if img and not img.startswith('http'):
                    img = HOST + img

            data.append({
                "title": t_text,
                "eps": "Full",
                "img": img,
                "url": href
            })
    except Exception as e:
        print(f"Error searching drama: {e}")

    # Fallback: if q= query produced 0 results, filter homepage & section lists by title substring
    if not data and title:
        q_lower = title.lower()
        all_latest = getOngoing(1) + getOngoing(2)
        for item in all_latest:
            if q_lower in item['title'].lower() and item['url'] not in seen_urls:
                seen_urls.add(item['url'])
                data.append(item)

    return data
