FROM node:20-slim

WORKDIR /usr/src/app

# Dépendances d'abord (cache de build)
COPY package*.json ./
RUN npm install --omit=dev

COPY . .

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "server.js"]
