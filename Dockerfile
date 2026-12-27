# syntax=docker/dockerfile:1
# The packages are plain JavaScript, so one build serves every platform.
FROM --platform=$BUILDPLATFORM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
# The lists for country and provider of addresses, in the public domain (PDDL). LogBrief renews
# them itself; these are for the start and for networks that cannot reach GitHub's downloads.
ADD https://github.com/sapics/ip-location-db/releases/download/latest/user-country.mmdb /lists/user-country.mmdb
ADD https://github.com/sapics/ip-location-db/releases/download/latest/iptoasn-asn.mmdb /lists/iptoasn-asn.mmdb
# Addresses known for attacks, in the public domain (Unlicense). GitHub does not say how old the
# list is, but LogBrief has to know; this runs whenever the list is another one.
ADD https://raw.githubusercontent.com/stamparm/ipsum/master/levels/3.txt /lists/ipsum.txt
RUN touch /lists/ipsum.txt && chmod -R a+rX /lists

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
# Their queries are the templates.
COPY examples ./examples
COPY --from=build /lists ./lists
RUN ln -s /app/src/cli.ts /usr/local/bin/logbrief
ENV NODE_ENV=production LOGBRIEF_CONFIG=/config/config.yaml LOGBRIEF_LISTS=/app/lists
USER node
VOLUME /data
HEALTHCHECK --interval=5m --timeout=10s --start-period=30s CMD ["logbrief", "health"]
ENTRYPOINT ["logbrief"]
CMD ["serve"]
