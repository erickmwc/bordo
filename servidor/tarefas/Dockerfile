FROM restic/restic:0.20.0 AS restic
FROM rclone/rclone:1.76.1 AS rclone
FROM protomaps/go-pmtiles:v1.31.2 AS pmtiles

FROM node:22-alpine
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
COPY --from=pmtiles /go-pmtiles /usr/local/bin/pmtiles
COPY repetir.sh /usr/local/bin/repetir
RUN chmod +x /usr/local/bin/repetir
ENV HOME=/tmp
ENTRYPOINT ["repetir"]
