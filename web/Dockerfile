FROM node:22-alpine

WORKDIR /app

# Copy self-contained Crosswordie web app (zero npm install needed)
COPY package.json server.js ./
COPY data ./data
COPY engine ./engine
COPY store ./store
COPY public ./public

# Create persistent player storage folder
RUN mkdir -p /app/storage && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV STORAGE_DIR=/app/storage

EXPOSE 3000

CMD ["node", "server.js"]
