FROM python:3.12-slim AS api
WORKDIR /srv/backend
COPY backend/pyproject.toml ./
COPY backend/app ./app
RUN pip install --no-cache-dir .
ENV SMART_HOME_DB_PATH=/data/haven.sqlite3
CMD ["python","-m","uvicorn","app.main:app","--host","0.0.0.0","--port","8160","--workers","1"]

FROM node:24-bookworm-slim AS web
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /srv/frontend/pascal
COPY frontend/integration ../integration
COPY frontend/pascal .
RUN npm ci --legacy-peer-deps && npm run build -- --webpack
CMD ["node","node_modules/next/dist/bin/next","start","--hostname","0.0.0.0","--port","3160"]
