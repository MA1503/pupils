# Build-Context: Repo-Root (damit app/ erreichbar ist)

# Stage 1: SvelteKit bauen (immer nativ amd64 — statische Dateien sind arch-unabhängig,
# verhindert QEMU-Deadlock bei npm ci unter emuliertem arm64)
# hadolint ignore=DL3029
FROM --platform=linux/amd64 node:20-alpine AS app-builder
WORKDIR /build
COPY app/package*.json ./
RUN npm ci
COPY app/ .
RUN npm run build

# Stage 2: Runtime
FROM couchdb:3.3.3

RUN apt-get update && apt-get install -y --no-install-recommends \
      nginx curl ca-certificates jq 7zip \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

# supercronic (multi-arch: erkennt Arch automatisch, SHA1-Verifikation)
RUN ARCH=$(uname -m) && \
    case "${ARCH}" in \
      x86_64)  SUPERCRONIC_ARCH=amd64; SHA=cd48d45c4b10f3f0bfdd3a57d054cd05ac96812b ;; \
      aarch64) SUPERCRONIC_ARCH=arm64; SHA=512f6736450c56555e01b363144c3c9d23abed4c ;; \
      *) echo "Unsupported arch: ${ARCH}" && exit 1 ;; \
    esac && \
    curl -fsSLo /usr/local/bin/supercronic \
      "https://github.com/aptible/supercronic/releases/download/v0.2.29/supercronic-linux-${SUPERCRONIC_ARCH}" && \
    echo "${SHA}  /usr/local/bin/supercronic" | sha1sum -c - && \
    chmod +x /usr/local/bin/supercronic

# Filen CLI v0.3.1 (Rust — managed Rclone = offizielles rclone, --yes/--no-input
# für den Betrieb ohne Terminal). Quelle: github.com/FilenCloudDienste/filen-cli-releases,
# SHA-256 = von GitHub veröffentlichter Asset-Digest.
# aarch64: musl-Binary (statisch, kein glibc-Problem auf Bookworm)
RUN ARCH=$(uname -m) && \
    case "${ARCH}" in \
      x86_64)  FILEN_BINARY="filen-cli-0.3.1-x86_64-unknown-linux-gnu" \
               FILEN_SHA="f2d1fc83b2c4fc3805528f5dec4d86faefb8b665c5e20d780ad6278a19e3de3f" ;; \
      aarch64) FILEN_BINARY="filen-cli-0.3.1-aarch64-unknown-linux-musl" \
               FILEN_SHA="a6064e3fc0f4e57bb0b437e125aa6c0a23aa6bdfc5d3bd19b560c9731ff5f5e8" ;; \
      *) echo "Unsupported arch: ${ARCH}" && exit 1 ;; \
    esac && \
    curl -fsSLo /usr/local/bin/filen \
      "https://github.com/FilenCloudDienste/filen-cli-releases/releases/download/0.3.1/${FILEN_BINARY}" && \
    echo "${FILEN_SHA}  /usr/local/bin/filen" | sha256sum -c - && \
    chmod +x /usr/local/bin/filen && \
    filen --version   # Build scheitert, wenn das Binary hier nicht startet

# Statische App-Dateien aus Stage 1
COPY --from=app-builder /build/build /var/www/pupils/

# rootfs (nginx config + scripts)
COPY pupils/rootfs/ /

RUN chmod +x /run.sh /app/backup.sh

ARG BUILD_VERSION

LABEL \
  io.hass.version="${BUILD_VERSION}" \
  io.hass.type="addon" \
  io.hass.arch="aarch64,amd64"

EXPOSE 8099

ENTRYPOINT ["/run.sh"]
