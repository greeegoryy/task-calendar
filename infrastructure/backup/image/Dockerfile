FROM postgres:17-alpine

# The entrypoint always runs as postgres, so it needs no privilege-switch helper.
RUN rm /usr/local/bin/gosu && apk upgrade --no-cache && apk add --no-cache curl jq openssl
COPY --chmod=755 backup.sh /usr/local/bin/dailyflow-backup
COPY --chmod=755 restore-check.sh /usr/local/bin/restore-check

USER postgres
ENTRYPOINT ["/usr/local/bin/dailyflow-backup"]
