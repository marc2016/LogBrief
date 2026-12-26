# syntax=docker/dockerfile:1
# The packages are plain JavaScript, so one build serves every platform.
FROM --platform=$BUILDPLATFORM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:26-slim
# Claude Code is not part of the image, see src/claude-code.ts.
LABEL org.opencontainers.image.source=https://github.com/marc2016/LogBrief
# Neither npm nor yarn is needed to run. Node.js and Claude Code bring their own root
# certificates; for an own authority, set NODE_EXTRA_CA_CERTS.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* \
  && install -d -o node -g node -m 0700 /data
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
RUN ln -s /app/src/cli.ts /usr/local/bin/logbrief
ENV NODE_ENV=production LOGBRIEF_CONFIG=/config/config.yaml
USER node
VOLUME /data
HEALTHCHECK --interval=5m --timeout=10s --start-period=30s CMD ["logbrief", "health"]
ENTRYPOINT ["logbrief"]
CMD ["serve"]
