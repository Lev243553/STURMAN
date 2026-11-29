# Terra PWA

Terra — адаптивный AI-интерфейс в стиле Violet Liquid Glass. Frontend: React + TypeScript + Vite. Backend: FastAPI.

## Возможности
- Чат с потоковыми ответами, остановкой генерации и локальной историей.
- Поиск, создание, удаление и экспорт диалогов.
- Светлая/тёмная темы и настройка температуры.
- Плагин GitHub: подключение токеном и репозиторием, просмотр файлов, чтение и сохранение файлов отдельными commits.
- Студия изображений Flux Schnell с выбором формата.
- PWA и адаптация под мобильные экраны.

## Backend
```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env
python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
В `.env` укажите `AI_API_KEY`, `AI_BASE_URL` и `AI_MODEL` вашего OpenAI-совместимого API. Для генерации изображений добавьте `REPLICATE_API_TOKEN` (Flux Schnell на Replicate).

## Frontend
Во втором PowerShell:
```powershell
cd frontend
npm install
npm run dev
```
Откройте http://localhost:5173.

## GitHub
В Terra откройте **Плагины → GitHub**. Введите Personal Access Token и репозиторий в формате `owner/repository`. Для Fine-grained token выберите только нужный репозиторий и разрешение **Contents: Read and write**. Terra проверит доступ до сохранения токена. Токен хранится локально в `backend/.terra_github.json`, не в браузере и не в истории чата. Не публикуйте этот файл и не добавляйте его в Git.

Плагин умеет просматривать каталог, читать текстовые файлы и сохранять изменения с commit. Изменения в GitHub применяются только после нажатия кнопки сохранения.

## Flux Schnell
Вкладка **Генерация изображений** использует Replicate API и модель Flux Schnell. Без `REPLICATE_API_TOKEN` генерация не запустится; чат при этом продолжит работать.

История чатов хранится локально в браузере. Для установки PWA на iPhone приложение нужно развернуть по HTTPS.
