FROM node:24-alpine

WORKDIR /app

# Install dependencies first for better layer caching (npm workspaces).
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    SERVE_CLIENT=1 \
    PORT=4000

EXPOSE 4000
CMD ["npm", "start"]
