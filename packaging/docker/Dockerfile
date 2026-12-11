FROM alpine:3.22

ARG TARGETARCH

COPY --chmod=755 bin/cybara-linux-${TARGETARCH} /usr/local/bin/cybara

RUN apk add --no-cache ca-certificates curl git

ENV CYBARA_HOME=/data \
    CYBARA_HOST=0.0.0.0 \
    PORT=4269

VOLUME ["/data"]
EXPOSE 4269

ENTRYPOINT ["cybara"]
CMD ["start"]
