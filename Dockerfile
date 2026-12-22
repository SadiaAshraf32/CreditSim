# Works on any Docker host (Hugging Face Spaces, Koyeb, Fly.io, Railway, ...)
FROM node:22-slim
WORKDIR /app
COPY client/package*.json client/
COPY server/package*.json server/
RUN npm install --prefix client && npm install --prefix server
COPY . .
RUN npm run build --prefix client
ENV NODE_ENV=production PORT=7860 DB_PATH=/tmp/creditsim.db
EXPOSE 7860
CMD ["node", "server/src/server.js"]
