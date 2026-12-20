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
COPY mockups/klar-varianten/assets/data/subject-colors.js ./mockups/klar-varianten/assets/data/subject-colors.js
COPY mockups/klar-varianten/assets/data/subjects.js ./mockups/klar-varianten/assets/data/subjects.js
COPY mockups/klar-varianten/assets/data/calendar-colors.js ./mockups/klar-varianten/assets/data/calendar-colors.js
COPY mockups/klar-varianten/assets/data/webuntis-notice-settings.js ./mockups/klar-varianten/assets/data/webuntis-notice-settings.js
COPY mockups/klar-varianten/assets/data/waste-schema.js ./mockups/klar-varianten/assets/data/waste-schema.js

CMD ["node", "scripts/start-addon.mjs"]
