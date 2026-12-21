FROM postgres:17.11-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends rclone jq ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --chmod=755 scripts/backups/backup-postgres.sh scripts/backups/check-r2-usage.sh /usr/local/bin/
USER postgres
ENTRYPOINT ["sleep"]
CMD ["infinity"]
