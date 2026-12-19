"""Tools the local model can call for facts it should not invent."""

from __future__ import annotations

import html
import ipaddress
import re
import socket
import xml.etree.ElementTree as ET
from datetime import datetime
from html.parser import HTMLParser
from urllib.parse import quote_plus, urlparse

import httpx

USER_AGENT = "KokoroAssistant/1.0 (local voice assistant)"
TIMEOUT = httpx.Timeout(12.0, connect=6.0)


def get_current_time() -> str:
    now = datetime.now().astimezone()
    return now.strftime("%A, %B %d, %Y, %I:%M %p %Z").replace(" 0", " ")


def top_news(limit: int = 6) -> str:
    items = _rss_items("https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en", limit)
    if not items:
        items = _rss_items("https://feeds.bbci.co.uk/news/rss.xml", limit)
    if not items:
        return "No headlines could be fetched."
    return "\n".join(f"- {item}" for item in items)


def web_search(query: str, limit: int = 5) -> str:
    query = (query or "").strip()
    if not query:
        return "The search query was empty."

    sections: list[str] = []
    news = _rss_items(
        "https://news.google.com/rss/search?q="
        + quote_plus(query)
        + "&hl=en-US&gl=US&ceid=US:en",
        limit,
    )
    if news:
        sections.append("News:\n" + "\n".join(f"- {item}" for item in news))

    wiki = _wikipedia_search(query, limit=3)
    if wiki:
        sections.append("Encyclopedia:\n" + "\n".join(f"- {item}" for item in wiki))

    if not sections:
        return f"No results were found for {query!r}."
    return "\n\n".join(sections)


def read_page(url: str) -> str:
    url = (url or "").strip()
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return "Only http and https pages can be read."
    if _is_private_host(parsed.hostname):
        return "That address is not a public page."

    try:
        with httpx.Client(timeout=TIMEOUT, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
            response = client.get(url)
            response.raise_for_status()
    except httpx.HTTPError as exc:
        return f"The page could not be read: {exc}"

    content_type = response.headers.get("content-type", "")
    text = response.text[:200_000]
    if "html" in content_type or text.lstrip().startswith("<"):
        text = _html_to_text(text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return "The page had no readable text."
    return text[:2500]


def run_tool(name: str, arguments: dict) -> str:
    if name == "get_current_time":
        return get_current_time()
    if name == "top_news":
        return top_news()
    if name == "web_search":
        return web_search(str(arguments.get("query", "")))
    if name == "read_page":
        return read_page(str(arguments.get("url", "")))
    return f"Unknown tool: {name}"


TOOL_SCHEMAS = [
    {
        "type": "function",
        "function": {
            "name": "get_current_time",
            "description": "Get the current local date and time from this computer.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "top_news",
            "description": "Get current news headlines. Use this when the user asks what is in the news.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "web_search",
            "description": "Search current news and encyclopedia pages for a factual question.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "The search query"},
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_page",
            "description": "Read the text of a public web page when a search result needs more detail.",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "The http or https URL to read"},
                },
                "required": ["url"],
            },
        },
    },
]


def _rss_items(url: str, limit: int) -> list[str]:
    try:
        with httpx.Client(timeout=TIMEOUT, follow_redirects=True, headers={"User-Agent": USER_AGENT}) as client:
            response = client.get(url)
            response.raise_for_status()
    except httpx.HTTPError:
        return []

    try:
        root = ET.fromstring(response.content)
    except ET.ParseError:
        return []

    items: list[str] = []
    for item in root.findall("./channel/item"):
        title = (item.findtext("title") or "").strip()
        if not title:
            continue
        published = (item.findtext("pubDate") or "").strip()
        link = (item.findtext("link") or "").strip()
        line = title
        if published:
            line += f" ({published})"
        if link:
            line += f" {link}"
        items.append(line)
        if len(items) >= limit:
            break
    return items


def _wikipedia_search(query: str, limit: int) -> list[str]:
    try:
        with httpx.Client(timeout=TIMEOUT, headers={"User-Agent": USER_AGENT}) as client:
            response = client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": query,
                    "format": "json",
                    "srlimit": limit,
                },
            )
            response.raise_for_status()
            hits = response.json().get("query", {}).get("search", [])
    except (httpx.HTTPError, ValueError):
        return []

    results: list[str] = []
    for hit in hits:
        title = hit.get("title") or ""
        snippet = re.sub("<[^>]+>", "", hit.get("snippet") or "")
        snippet = html.unescape(snippet).strip()
        if title:
            results.append(f"{title}: {snippet} https://en.wikipedia.org/wiki/{quote_plus(title.replace(' ', '_'))}")
    return results


def _is_private_host(hostname: str) -> bool:
    host = hostname.strip("[]").lower()
    if host in {"localhost", "127.0.0.1", "::1"} or host.endswith(".local"):
        return True
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return True
    for info in infos:
        address = info[4][0]
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            return True
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            return True
    return False


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip = 0
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs) -> None:
        if tag in {"script", "style", "noscript"}:
            self._skip += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in {"script", "style", "noscript"} and self._skip:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if not self._skip:
            text = data.strip()
            if text:
                self.parts.append(text)


def _html_to_text(markup: str) -> str:
    parser = _TextExtractor()
    try:
        parser.feed(markup)
    except Exception:
        return re.sub("<[^>]+>", " ", markup)
    return " ".join(parser.parts)
