import base64
import json
import os
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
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
    version="4.0.0"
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
    path: str = Field(
        min_length=1,
        max_length=500
    )
    content: str = Field(
        max_length=1000000
    )
    message: str = Field(
        min_length=1,
        max_length=200
    )


class ImageRequest(BaseModel):
    prompt: str = Field(
        min_length=3,
        max_length=2000
    )
    aspect_ratio: str = "1:1"
    quality: str = "high"
    resolution_tier: str = "4k"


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
        "model": MODEL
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
def github_tree(path: str = ""):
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

    data = github_call(endpoint)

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
def github_read(path: str):
    item = github_call(
        "contents/" + path.lstrip("/")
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
            "contents/" + path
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