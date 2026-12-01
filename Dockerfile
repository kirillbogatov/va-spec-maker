# Серверный режим VA Spec Maker в контейнере.
# Сборка:  docker build -t va-spec-maker .
# Запуск:  docker run -d -p 8080:8080 -v va-data:/data --name va-spec-maker va-spec-maker
# Данные (projects.sqlite, users.json, backups/) лежат в томе /data.
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY web/package.json web/
COPY server/package.json server/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:server
ENV DATA_DIR=/data PORT=8080 HOST=0.0.0.0
VOLUME /data
EXPOSE 8080
CMD ["npm", "run", "start:server"]
