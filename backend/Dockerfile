FROM node:22-alpine AS build
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
COPY src ./src
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder?schema=public"
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S opsbridge && adduser -S opsbridge -G opsbridge
COPY --from=build --chown=opsbridge:opsbridge /app/node_modules ./node_modules
COPY --from=build --chown=opsbridge:opsbridge /app/dist ./dist
COPY --from=build --chown=opsbridge:opsbridge /app/prisma ./prisma
COPY --from=build --chown=opsbridge:opsbridge /app/package.json ./package.json
USER opsbridge
EXPOSE 3000
CMD ["node", "dist/server.js"]
