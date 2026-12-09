FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
ENV PORT=3000 DATABASE_PATH=/data/drivesphere.db DEMO_MODE=0
EXPOSE 3000
CMD ["node", "src/server.js"]
