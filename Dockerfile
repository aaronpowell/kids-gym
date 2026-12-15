# syntax=docker/dockerfile:1
# Zero runtime npm dependencies: Node runs the TypeScript directly (type stripping)
# and uses the built-in node:sqlite module, so the image is multi-arch friendly.
FROM node:24-alpine

RUN apk add --no-cache tzdata \
  && mkdir -p /data /app \
  && chown node:node /data

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DATA_DIR=/data

COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node content ./content
COPY --chown=node:node public ./public

USER node
VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.ts"]
