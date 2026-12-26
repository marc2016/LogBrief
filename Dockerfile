# syntax=docker/dockerfile:1
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
# Claude Code is one program without further files.
ARG CLAUDE_CODE_VERSION=2.1.352
RUN npm install --global --no-audit --no-fund "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}" \
  && cp -L "$(command -v claude)" /usr/local/bin/claude-program \
  && /usr/local/bin/claude-program --version

FROM node:26-slim
# Neither npm nor yarn is needed to run. Node.js and Claude Code bring their own root
# certificates; for an own authority, set NODE_EXTRA_CA_CERTS.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* \
  && install -d -o node -g node -m 0700 /data
COPY --from=build /usr/local/bin/claude-program /usr/local/bin/claude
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
