FROM node:22-bookworm-slim

ENV NODE_ENV=production TZ=Europe/Berlin
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY dist ./dist
COPY scripts ./scripts
COPY mockups/klar-varianten/assets/data/google-route-traffic.js ./mockups/klar-varianten/assets/data/google-route-traffic.js
COPY mockups/klar-varianten/assets/data/app-settings-schema.js ./mockups/klar-varianten/assets/data/app-settings-schema.js
COPY mockups/klar-varianten/assets/data/organizer-schema.js ./mockups/klar-varianten/assets/data/organizer-schema.js

CMD ["node", "scripts/start-addon.mjs"]
