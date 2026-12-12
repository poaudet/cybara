FROM alpine:3.22

ARG TARGETARCH

COPY bin/ /tmp/cybara-bin/
RUN case "$TARGETARCH" in \
      amd64) cli_arch=x64-musl ;; \
      arm64) cli_arch=arm64-musl ;; \
      *) echo "Unsupported target architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac && install -m 755 "/tmp/cybara-bin/cybara-linux-$cli_arch" /usr/local/bin/cybara && rm -r /tmp/cybara-bin

RUN apk add --no-cache ca-certificates curl git libgcc libstdc++

ENV CYBARA_HOME=/data \
    CYBARA_HOST=0.0.0.0 \
    PORT=4269

VOLUME ["/data"]
EXPOSE 4269

ENTRYPOINT ["cybara"]
CMD ["start"]
