FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
# mongodb is optional; bundled so SERVER_LENS_MONGO_URL works out of the box
RUN npm ci --omit=dev && npm install --no-save --omit=dev mongodb
COPY bin ./bin
COPY src ./src
COPY public ./public
ENV PORT=4000 SERVER_LENS_DATA=/data/server-lens-data.json NODE_ENV=production
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 4000
USER node
CMD ["node", "bin/server-lens.js"]
