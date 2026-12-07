FROM postgres:17-bookworm

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     pgbackrest \
     zstd \
     ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /etc/postgresql /etc/pgbackrest /var/lib/pgbackrest /var/log/pgbackrest /var/spool/pgbackrest \
  && chown -R postgres:postgres /etc/pgbackrest /var/lib/pgbackrest /var/log/pgbackrest /var/spool/pgbackrest

COPY postgresql.conf /etc/postgresql/postgresql.conf
COPY pgbackrest.conf.tmpl /etc/pgbackrest/pgbackrest.conf.tmpl
COPY entrypoint-pg.sh /usr/local/bin/entrypoint-pg.sh
COPY apply-scada-sql.sh /docker-entrypoint-initdb.d/10-apply-scada-sql.sh
COPY init-pgbackrest-stanza.sh /docker-entrypoint-initdb.d/99-init-pgbackrest-stanza.sh

RUN chmod 644 /etc/postgresql/postgresql.conf /etc/pgbackrest/pgbackrest.conf.tmpl \
  && chmod 755 /usr/local/bin/entrypoint-pg.sh /docker-entrypoint-initdb.d/10-apply-scada-sql.sh /docker-entrypoint-initdb.d/99-init-pgbackrest-stanza.sh

ENV PGDATA=/var/lib/postgresql/data/pgdata \
    PGBACKREST_STANZA=scada \
    PGBACKREST_REPO1_PATH=/var/lib/pgbackrest \
    PGBACKREST_RETENTION_FULL=1 \
    PGBACKREST_RETENTION_DIFF=7 \
    PG_SHARED_BUFFERS=256MB \
    PG_EFFECTIVE_CACHE_SIZE=1GB \
    PG_WORK_MEM=8MB

ENTRYPOINT ["/usr/local/bin/entrypoint-pg.sh"]
CMD ["postgres", "-c", "config_file=/etc/postgresql/postgresql.conf"]
