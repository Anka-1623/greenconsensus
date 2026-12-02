# GreenConsensus: one container serves the Rust engine and the built UI on a single port.
#   docker build -t greenconsensus .
#   docker run --rm -p 8080:8080 greenconsensus      # → http://localhost:8080
#
# Runtime settings (all optional): PORT, HOST, GC_MAX_SESSIONS, GC_SESSION_TTL_MIN, GC_MAX_SPEED,
# GC_MAX_VALIDATORS, GC_MAX_EXPERIMENT_BLOCKS, GC_CORS_ORIGIN. See README "Canlıya alma".

# ---- 1) web UI -------------------------------------------------------------
FROM node:22-bookworm-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

# ---- 2) Rust engine --------------------------------------------------------
# bookworm on both sides so the binary's glibc matches the runtime image.
FROM rust:1-bookworm AS engine
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
# gc-core embeds data/pvgis-ankara-summary.json at compile time (include_str!)
COPY data ./data
# patched printpdf (workspace [patch.crates-io], see vendor/printpdf/PATCH.md)
COPY vendor ./vendor
RUN cargo build --release --locked -p gc-server

# ---- 3) runtime ------------------------------------------------------------
FROM debian:bookworm-slim
RUN useradd --uid 1000 --create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=engine /app/target/release/gc-server /usr/local/bin/gc-server
COPY --from=web /app/web/dist /app/web/dist
ENV HOST=0.0.0.0 \
    PORT=8080 \
    WEB_DIST=/app/web/dist
USER app
EXPOSE 8080
CMD ["gc-server"]
