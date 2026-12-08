FROM node:24-bookworm-slim AS dependencies
WORKDIR /game
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /game
COPY --from=dependencies --chown=node:node /game/node_modules/ws ./node_modules/ws
COPY --chown=node:node server/bible-racing/server.mjs ./server/bible-racing/server.mjs
COPY --chown=node:node src/lib/bibleRacing/course.mjs src/lib/bibleRacing/physics.mjs ./src/lib/bibleRacing/
ENV NODE_ENV=production RACING_PORT=8787
EXPOSE 8787
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+(process.env.RACING_PORT||8787)+'/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server/bible-racing/server.mjs"]
