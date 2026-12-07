FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src/ ./src/
RUN npm run build

FROM nginx:stable-alpine
COPY --from=build /app/dist/index.html /usr/share/nginx/html/index.html
