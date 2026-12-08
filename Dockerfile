# Stage 1: Build static Vite bundle
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
RUN npm install

COPY . .
RUN npm run build

# Stage 2: Serve static bundle + dynamic /trip/:id OG previews & branded /card-image/:id.jpg via Node 22 on Cloud Run port 8080
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache font-dejavu && npm install --no-save sharp
COPY server.mjs ./server.mjs
COPY --from=builder /app/dist ./dist

EXPOSE 8080
CMD ["node", "server.mjs"]
