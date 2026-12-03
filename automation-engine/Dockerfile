FROM mcr.microsoft.com/playwright:v1.61.1-jammy

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci --include=dev

COPY . .

RUN npx prisma generate && npm run build && npm prune --omit=dev

ENV NODE_ENV=production \
    NODE_OPTIONS="--max-old-space-size=384"

EXPOSE 3000

CMD ["node", "dist/index.js"]
