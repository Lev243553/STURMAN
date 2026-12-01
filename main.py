import base64
import json
import os
import ipaddress
import socket
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from urllib.request import Request, urlopen, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, Response
from openai import OpenAI
from pydantic import BaseModel, Field

load_dotenv()

MODEL = os.getenv(
    "AI_MODEL",
    os.getenv("CLODEX_MODEL", "gpt-6.1-terra")
)

AI_BASE = os.getenv(
    "AI_BASE_URL",
    os.getenv("CLODEX_BASE_URL", "https://clodex.xyz/v1")
)

CONFIG_PATH = Path(__file__).with_name(".terra_github.json")

app = FastAPI(
    title="Terra API",
    version="5.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        x.strip()
        for x in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173"
        ).split(",")
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


# ============================================================
# MODELS
# ============================================================

class Message(BaseModel):
    role: str = Field(
        pattern="^(system|user|assistant)$"
    )
    content: str = Field(
        min_length=1,
        max_length=30000
    )


class ChatRequest(BaseModel):
    messages: list[Message] = Field(
        min_length=1,
        max_length=80
    )
    stream: bool = True
    temperature: float = Field(
        default=0.7,
        ge=0,
        le=2
    )


class GithubConfig(BaseModel):
    token: str = Field(
        min_length=10,
        max_length=300
    )
    repo: str = Field(
        pattern=r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$"
    )


class GithubWrite(BaseModel):
    path: str = Field(min_length=1, max_length=500)
    content: str = Field(max_length=1000000)
    message: str = Field(min_length=1, max_length=200)
    branch: str | None = Field(default=None, min_length=1, max_length=100)


class ImageRequest(BaseModel):
    prompt: str = Field(
        min_length=3,
        max_length=2000
    )
    aspect_ratio: str = "1:1"
    quality: str = "high"
    resolution_tier: str = "4k"


class ChessTTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1200)


class ReadUrlRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)


class GithubPullRequest(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(default="", max_length=10000)
    branch: str = Field(min_length=3, max_length=80)


# ============================================================
# AI
# ============================================================

def ai_client():
    key = (
        os.getenv("AI_API_KEY")
        or os.getenv("CLODEX_API_KEY")
    )

    if not key:
        raise HTTPException(
            503,
            "Не задан ключ API модели в backend/.env"
        )

    return OpenAI(
        api_key=key,
        base_url=AI_BASE,
        timeout=120,
        max_retries=1
    )


def text_content(content: Any) -> str:
    if isinstance(content, str):
        return content

    if isinstance(content, list):
        return "".join(
            item.get("text", "")
            for item in content
            if isinstance(item, dict)
            and item.get("type") in ("text", "output_text")
        )

    return ""


SYSTEM_PROMPT = """
Ты — Штурман, интеллектуальный помощник.

ТВОЙ ЯЗЫК:
- Отвечай естественным, грамотным русским языком.
- Если пользователь пишет по-русски, отвечай по-русски.
- Не используй искусственные приветствия в каждом ответе.
- Не повторяй вопрос пользователя без необходимости.

ОБЯЗАТЕЛЬНОЕ ФОРМАТИРОВАНИЕ:
- Всегда разделяй слова пробелами.
- Никогда не склеивай соседние слова.
- Соблюдай русскую пунктуацию.
- После точки, запятой, двоеточия и других знаков
  ставь пробел, если далее идёт новое слово.
- Разделяй длинные ответы на абзацы.
- Не соединяй приветствие и следующий вопрос.
- Не пропускай пробелы между словами и предложениями.

ПРИМЕРЫ:

Правильно:
Здравствуйте! Чем могу помочь?

Неправильно:
Здравствуйте!Чеммогупомочь?

Правильно:
Похоже, вы написали «пр». Чем могу помочь?

Неправильно:
Похоже,вынаписали«пр».Чеммогупомочь?

ПЕРЕД ОТПРАВКОЙ:
Проверь, что слова не склеены, пробелы присутствуют,
а предложения и абзацы правильно разделены.

Отвечай понятно, по существу и без лишней воды.
"""


def prepare_messages(messages: list[Message]):
    prepared = [
        message.model_dump()
        for message in messages
        if message.role != "system"
    ]

    prepared.insert(
        0,
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        }
    )

    return prepared


# ============================================================
# HEALTH
# ============================================================

@app.get("/api/health")
def health():
    return {
        "ok": True,
        "model": MODEL,
        "version": app.version
    }


@app.get("/api/capabilities")
def capabilities():
    github = load_github()
    ai_ready = bool(os.getenv("AI_API_KEY") or os.getenv("CLODEX_API_KEY"))
    image_ready = bool(os.getenv("CLODEX_API_KEY") or os.getenv("AI_API_KEY"))
    return {
        "version": app.version,
        "model": MODEL,
        "modules": [
            {"id": "chat", "name": "AI-чат", "available": ai_ready, "type": "core"},
            {"id": "web-reader", "name": "Чтение публичных ссылок", "available": True, "type": "built-in"},
            {"id": "image-generation", "name": "Генерация изображений", "available": image_ready, "type": "provider"},
            {"id": "github", "name": "GitHub", "available": bool(github.get("token") and github.get("repo")), "type": "integration", "repo": github.get("repo") if github.get("token") else None},
            {"id": "speech-input", "name": "Голосовой ввод", "available": "browser", "type": "device"},
            {"id": "speech-output", "name": "Озвучивание ответов", "available": "browser", "type": "device"}
        ]
    }


# ============================================================
# CHAT
# ============================================================

@app.post("/api/chat")
def chat(payload: ChatRequest):
    client = ai_client()
    messages = prepare_messages(payload.messages)

    temperature = min(payload.temperature, 0.6)

    if not payload.stream:
        try:
            response = client.chat.completions.create(
                model=MODEL,
                messages=messages,
                stream=False,
                temperature=temperature
            )

            answer = ""

            if response.choices:
                answer = text_content(
                    response.choices[0].message.content
                )

            return {
                "content": answer,
                "model": MODEL
            }

        except Exception as error:
            raise HTTPException(
                502,
                str(error)
            )

    def events():
        try:
            stream = client.chat.completions.create(
                model=MODEL,
                messages=messages,
                stream=True,
                temperature=temperature
            )

            received = False

            for chunk in stream:
                if not chunk.choices:
                    continue

                delta = text_content(
                    chunk.choices[0].delta.content
                )

                if not delta:
                    continue

                received = True

                yield (
                    "data: "
                    + json.dumps(
                        {"delta": delta},
                        ensure_ascii=False
                    )
                    + "\n\n"
                )

            if not received:
                response = client.chat.completions.create(
                    model=MODEL,
                    messages=messages,
                    stream=False,
                    temperature=temperature
                )

                answer = ""

                if response.choices:
                    answer = text_content(
                        response.choices[0].message.content
                    )

                if answer:
                    yield (
                        "data: "
                        + json.dumps(
                            {"delta": answer},
                            ensure_ascii=False
                        )
                        + "\n\n"
                    )
                else:
                    yield (
                        "data: "
                        + json.dumps(
                            {
                                "error": (
                                    "Модель вернула пустой ответ. "
                                    "Проверьте имя модели и API-ключ."
                                )
                            },
                            ensure_ascii=False
                        )
                        + "\n\n"
                    )

            yield "data: [DONE]\n\n"

        except Exception as error:
            yield (
                "data: "
                + json.dumps(
                    {"error": str(error)},
                    ensure_ascii=False
                )
                + "\n\n"
            )

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no"
        }
    )


# ============================================================
# GITHUB CONFIGURATION
# ============================================================

def load_github():
    if CONFIG_PATH.exists():
        try:
            return json.loads(
                CONFIG_PATH.read_text("utf-8")
            )
        except Exception:
            pass

    return {}


def save_github(data):
    CONFIG_PATH.write_text(
        json.dumps(data, ensure_ascii=False),
        encoding="utf-8"
    )

    try:
        os.chmod(CONFIG_PATH, 0o600)
    except Exception:
        pass


def github_call(path, method="GET", body=None):
    config = load_github()

    token = config.get("token")
    repo = config.get("repo")

    if not token or not repo:
        raise HTTPException(
            400,
            "Сначала подключите GitHub в разделе «Плагины»."
        )

    url = (
        "https://api.github.com/repos/"
        + repo
        + "/"
        + path.lstrip("/")
    )

    data = (
        json.dumps(body).encode()
        if body is not None
        else None
    )

    request = Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "Terra-AI"
        }
    )

    try:
        with urlopen(request, timeout=30) as response:
            return json.loads(
                response.read().decode() or "{}"
            )

    except HTTPError as error:
        detail = error.read().decode(
            errors="replace"
        )

        try:
            detail = json.loads(detail).get(
                "message",
                detail
            )
        except Exception:
            pass

        raise HTTPException(
            error.code,
            f"GitHub: {detail}"
        )

    except (URLError, TimeoutError) as error:
        raise HTTPException(
            502,
            f"Не удалось связаться с GitHub: {error}"
        )


@app.get("/api/github/config")
def github_status():
    config = load_github()

    return {
        "connected": bool(
            config.get("token")
            and config.get("repo")
        ),
        "repo": config.get("repo", ""),
        "token_saved": bool(config.get("token"))
    }


@app.post("/api/github/config")
def github_connect(config: GithubConfig):
    old_config = load_github()

    save_github({
        "token": config.token,
        "repo": config.repo
    })

    try:
        info = github_call("")

        return {
            "connected": True,
            "repo": info.get(
                "full_name",
                config.repo
            ),
            "private": info.get("private", False)
        }

    except Exception:
        if old_config:
            save_github(old_config)
        else:
            try:
                CONFIG_PATH.unlink()
            except Exception:
                pass

        raise



@app.post("/api/github/branch")
def github_create_branch(payload: GithubPullRequest):
    repo_info = github_call("")
    base = repo_info.get("default_branch", "main")
    branch = payload.branch.strip().replace(" ", "-")
    if not all(ch.isalnum() or ch in "-_/" for ch in branch) or branch.startswith("/") or ".." in branch:
        raise HTTPException(400, "Некорректное имя ветки.")
    ref = github_call("git/ref/heads/" + base)
    github_call("git/refs", "POST", {
        "ref": "refs/heads/" + branch,
        "sha": ref["object"]["sha"]
    })
    return {"ok": True, "branch": branch, "base": base}


@app.post("/api/github/pull-request")
def github_create_pull_request(payload: GithubPullRequest):
    repo_info = github_call("")
    base = repo_info.get("default_branch", "main")
    branch = payload.branch.strip().replace(" ", "-")
    if not all(ch.isalnum() or ch in "-_/" for ch in branch) or branch.startswith("/") or ".." in branch:
        raise HTTPException(400, "Некорректное имя ветки.")
    github_call("git/ref/heads/" + branch)
    result = github_call("pulls", "POST", {
        "title": payload.title,
        "body": payload.body,
        "head": branch,
        "base": base
    })
    return {
        "ok": True,
        "number": result.get("number"),
        "url": result.get("html_url"),
        "branch": branch,
        "base": base
    }


@app.delete("/api/github/config")
def github_disconnect():
    try:
        CONFIG_PATH.unlink()
    except FileNotFoundError:
        pass

    return {
        "connected": False
    }


@app.get("/api/github/tree")
def github_tree(path: str = "", ref: str | None = None):
    config = load_github()
    repo = github_call("")

    branch = (
        config.get("branch")
        or repo.get("default_branch", "main")
    )

    endpoint = (
        "contents/" + path.strip("/")
        if path.strip("/")
        else "contents"
    )

    selected_ref = ref or branch
    data = github_call(endpoint + "?ref=" + selected_ref)

    if isinstance(data, dict):
        data = [data]

    items = [
        {
            "path": item.get("path", ""),
            "name": item.get("name", ""),
            "type": (
                "dir"
                if item.get("type") == "dir"
                else "file"
            ),
            "size": item.get("size", 0)
        }
        for item in data
        if isinstance(item, dict)
    ]

    return {
        "repo": config.get("repo"),
        "branch": branch,
        "items": items
    }


@app.get("/api/github/file")
def github_read(path: str, ref: str | None = None):
    config = load_github()
    selected_ref = ref or config.get("branch") or github_call("").get("default_branch", "main")
    item = github_call(
        "contents/" + path.lstrip("/") + "?ref=" + selected_ref
    )

    if item.get("encoding") != "base64":
        raise HTTPException(
            415,
            "Этот файл нельзя показать как текст."
        )

    try:
        content = base64.b64decode(
            item["content"]
        ).decode("utf-8")

    except Exception:
        raise HTTPException(
            415,
            "Файл не является UTF-8 текстом."
        )

    return {
        "path": path,
        "content": content,
        "sha": item.get("sha")
    }


@app.put("/api/github/file")
def github_write(payload: GithubWrite):
    path = payload.path.strip("/")

    try:
        old = github_call(
            "contents/" + path + ("?ref=" + payload.branch if payload.branch else "")
        )

    except HTTPException as error:
        if error.status_code == 404:
            old = {}
        else:
            raise

    body = {
        "message": payload.message,
        "content": base64.b64encode(
            payload.content.encode()
        ).decode()
    }
    if payload.branch:
        if not all(ch.isalnum() or ch in "-_/" for ch in payload.branch) or ".." in payload.branch:
            raise HTTPException(400, "Некорректное имя ветки.")
        body["branch"] = payload.branch

    if old.get("sha"):
        body["sha"] = old["sha"]

    result = github_call(
        "contents/" + path,
        "PUT",
        body
    )

    return {
        "ok": True,
        "path": path,
        "commit": result.get(
            "commit",
            {}
        ).get("html_url")
    }



# ============================================================
# WEB READER — SAFE PUBLIC HTTP/HTTPS URL FETCH
# ============================================================

class _PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.title_parts = []
        self.in_title = False
        self.skip_depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript", "svg", "nav", "footer", "header"):
            self.skip_depth += 1
        if tag == "title":
            self.in_title = True
        if tag in ("p", "br", "div", "article", "section", "h1", "h2", "h3", "li"):
            self.parts.append("\\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript", "svg", "nav", "footer", "header") and self.skip_depth:
            self.skip_depth -= 1
        if tag == "title":
            self.in_title = False
        if tag in ("p", "div", "article", "section", "li"):
            self.parts.append("\\n")

    def handle_data(self, data):
        if self.skip_depth:
            return
        clean = " ".join(data.split())
        if not clean:
            return
        if self.in_title:
            self.title_parts.append(clean)
        self.parts.append(clean)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _validate_public_url(raw_url: str):
    try:
        parsed = urlsplit(raw_url.strip())
        port = parsed.port
    except ValueError:
        raise HTTPException(400, "Некорректный адрес или номер порта.")
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(400, "Нужна публичная ссылка http:// или https://.")
    if parsed.username or parsed.password:
        raise HTTPException(400, "Ссылки с логином и паролем запрещены.")
    if port not in (None, 80, 443):
        raise HTTPException(400, "Разрешены только стандартные порты 80 и 443.")
    host = parsed.hostname.rstrip(".")
    if host.lower() in ("localhost",) or host.lower().endswith((".localhost", ".local", ".internal")):
        raise HTTPException(400, "Локальные адреса недоступны.")
    try:
        addresses = socket.getaddrinfo(host, port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
        ips = {item[4][0].split("%")[0] for item in addresses}
        if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
            raise HTTPException(400, "Ссылка должна вести на публичный интернет-адрес.")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, "Не удалось проверить адрес ссылки.")
    return parsed


@app.post("/api/read-url")
def read_url(payload: ReadUrlRequest):
    parsed = _validate_public_url(payload.url)
    request = Request(
        payload.url.strip(),
        headers={
            "User-Agent": "ShturmanReader/1.0",
            "Accept": "text/html,text/plain,application/xhtml+xml"
        }
    )
    try:
        opener = build_opener(_NoRedirect())
        with opener.open(request, timeout=15) as response:
            content_type = response.headers.get("Content-Type", "").lower()
            if not any(kind in content_type for kind in ("text/html", "text/plain", "application/xhtml+xml")):
                raise HTTPException(415, "Эта ссылка не ведёт на текстовую веб-страницу.")
            raw = response.read(1_500_001)
            if len(raw) > 1_500_000:
                raise HTTPException(413, "Страница слишком большая для чтения.")
            charset = response.headers.get_content_charset() or "utf-8"
            html = raw.decode(charset, errors="replace")
    except HTTPException:
        raise
    except HTTPError as error:
        if 300 <= error.code < 400:
            raise HTTPException(400, "Ссылка перенаправляет на другой адрес. Вставьте конечную ссылку.")
        raise HTTPException(error.code, "Не удалось открыть страницу.")
    except (URLError, TimeoutError, OSError):
        raise HTTPException(502, "Не удалось загрузить страницу. Проверьте ссылку и попробуйте ещё раз.")

    parser = _PageText()
    try:
        parser.feed(html)
    except Exception:
        pass
    text = " ".join(" ".join(parser.parts).split())
    if not text:
        text = "На странице не найден доступный текст."
    return {
        "url": payload.url.strip(),
        "title": " ".join(parser.title_parts)[:240] or parsed.hostname,
        "content": text[:18000]
    }


# ============================================================
# CLODEX IMAGE GENERATION
# ============================================================

@app.post("/api/images/generate")
def generate_image(payload: ImageRequest):
    token = (
        os.getenv("CLODEX_API_KEY")
        or os.getenv("AI_API_KEY")
    )

    if not token:
        raise HTTPException(
            503,
            "Добавьте CLODEX_API_KEY в backend/.env."
        )

    ratio = {
        "1:1": "1:1",
        "16:9": "16:9",
        "9:16": "9:16",
        "4:3": "4:3",
        "3:2": "3:2",
        "2:3": "2:3"
    }.get(
        payload.aspect_ratio,
        "1:1"
    )

    body = {
        "model": os.getenv(
            "CLODEX_IMAGE_MODEL",
            "gpt-image-2.6-sunburst"
        ),
        "prompt": payload.prompt,
        "n": 1,
        "resolutionTier": (
            payload.resolution_tier
            if payload.resolution_tier in ("1k", "2k", "4k")
            else "4k"
        ),
        "aspectRatio": ratio,
        "quality": (
            payload.quality
            if payload.quality in ("low", "medium", "high")
            else "high"
        ),
        "output_format": "png",
        "stream": True,
        "partial_images": 1
    }

    request = Request(
        "https://clodex.xyz/v1/images/generations",
        data=json.dumps(body).encode(),
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
            "User-Agent": "Terra-AI"
        }
    )

    try:
        image_b64 = ""

        with urlopen(request, timeout=240) as response:
            for raw_line in response:
                line = raw_line.decode(
                    "utf-8",
                    errors="replace"
                ).strip()

                if not line.startswith("data:"):
                    continue

                raw = line[5:].strip()

                if not raw or raw == "[DONE]":
                    continue

                try:
                    event = json.loads(raw)
                except json.JSONDecodeError:
                    continue

                if event.get("type") == "image_generation.completed":
                    image_b64 = (
                        event.get("b64_json")
                        or image_b64
                    )

                elif (
                    event.get("type") in (
                        "error",
                        "image_generation.failed"
                    )
                    or event.get("error")
                ):
                    raise HTTPException(
                        502,
                        "Clodex: "
                        + str(
                            event.get("error")
                            or event.get("message")
                            or "ошибка генерации"
                        )
                    )

        if not image_b64:
            raise HTTPException(
                502,
                "Clodex завершил поток, но не вернул изображение."
            )

        try:
            base64.b64decode(
                image_b64,
                validate=True
            )
        except Exception:
            raise HTTPException(
                502,
                "Clodex вернул некорректные данные изображения."
            )

        return {
            "status": "succeeded",
            "model": body["model"],
            "images": [
                "data:image/png;base64," + image_b64
            ]
        }

    except HTTPException:
        raise

    except HTTPError as error:
        detail = error.read().decode(
            errors="replace"
        )

        try:
            parsed = json.loads(detail)
            detail = (
                parsed.get("error", {}).get("message")
                or parsed.get("message")
                or detail
            )
        except Exception:
            pass

        raise HTTPException(
            error.code,
            f"Clodex API: {detail}"
        )

    except (TimeoutError, URLError) as error:
        raise HTTPException(
            504,
            f"Не удалось получить изображение от Clodex: {error}"
        )

    except Exception as error:
        raise HTTPException(
            502,
            f"Ошибка генерации через Clodex: {error}"
        )

# ============================================================
# CHESS COMMENTATOR TTS (DeepInfra / Xiaomi MiMo)
# ============================================================

@app.post("/api/tts/chess")
def chess_tts(payload: ChessTTSRequest):
    token = os.getenv("DEEPINFRA_API_KEY")
    if not token:
        raise HTTPException(503, "Голосовой комментатор не настроен: добавьте DEEPINFRA_API_KEY в переменные окружения backend.")
    body = json.dumps({
        "model": os.getenv("DEEPINFRA_TTS_MODEL", "XiaomiMiMo/MiMo-V2.5-tts"),
        "input": payload.text,
        "voice": os.getenv("DEEPINFRA_TTS_VOICE", "default"),
        "response_format": "mp3"
    }).encode("utf-8")
    request = Request(
        os.getenv("DEEPINFRA_TTS_URL", "https://api.deepinfra.com/v1/openai/audio/speech"),
        data=body,
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
        method="POST"
    )
    try:
        with urlopen(request, timeout=90) as response:
            audio = response.read(12_000_000)
            if not audio:
                raise HTTPException(502, "Сервис озвучивания вернул пустой файл.")
            return Response(content=audio, media_type=response.headers.get("Content-Type", "audio/mpeg"))
    except HTTPError as error:
        detail = error.read(1200).decode("utf-8", errors="replace")
        raise HTTPException(502, f"Ошибка Xiaomi MiMo TTS: {detail[:500]}")
    except (URLError, TimeoutError, OSError) as error:
        raise HTTPException(502, f"Не удалось связаться с сервисом озвучивания: {error}")
