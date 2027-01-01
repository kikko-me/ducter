# Ducter's container image (design/box.md): the image is the program, /data is everything that is yours.
#
# The binary is the release's own, never built here: the `bundle` context holds amd64/ducter and
# arm64/ducter. scripts/ci/image.sh lays it out and builds (release.yml, ci.yml).
FROM debian:13-slim
ARG TARGETARCH
ARG VERSION=0.0.0
ARG REVISION=

# What a task, an agent's own installer and the document check need. pipx is how Nowledge Mem's
# command line installs. No AI agent is here: those are the person's, installed into /data.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      tini ca-certificates curl git openssh-client procps lsof tzdata \
      poppler-utils pipx \
 && rm -rf /var/lib/apt/lists/*

# What Ducter's own browser needs (CHROME_PACKAGES in packages/core/src/browser/chrome.ts, under Debian 13's
# names; scripts/image.test.ts holds the two together). Chrome itself is downloaded into /data on the first tap.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libasound2t64 libatk-bridge2.0-0t64 libatk1.0-0t64 libatspi2.0-0t64 libcairo2 libcups2t64 \
      libcurl3t64-gnutls libdbus-1-3 libexpat1 libgbm1 libglib2.0-0t64 libnspr4 libnss3 libpango-1.0-0 \
      libudev1 libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxkbcommon0 libxrandr2 \
      fonts-liberation fonts-noto-cjk \
 && rm -rf /var/lib/apt/lists/*

# ssh refuses a user id the system has no name for, and looks for ~/.ssh where /etc/passwd says home
# is. Ducter runs as whoever owns /data, so every ordinary id is `ducter`, at home in /data: nothing
# to write at a start, with `user:` set or a read-only system too.
RUN awk -F: '{ print; seen[$3] = 1 } END { \
      line = "ducter:x:%d:%d:Ducter:/data:/bin/bash\n"; printf line, 1000, 1000; seen[1000] = 1; \
      for (i = 1; i < 65534; i++) if (!(i in seen)) printf line, i, i }' /etc/passwd >/tmp/passwd \
 && cat /tmp/passwd >/etc/passwd && rm /tmp/passwd \
 && mkdir /data && printf '%s\n' "$VERSION" 1 >/etc/ducter-image
# The second line is what this image provides, as one number: IMAGE_LEVEL in packages/protocol/src/image.ts.

COPY --from=bundle --chmod=755 ${TARGETARCH}/ducter /usr/local/lib/ducter/ducter
COPY --chmod=755 ducter.sh /usr/local/bin/ducter
# What Ducter's Chrome runs inside of (packages/core/src/browser/run.ts). python3 is pipx's.
COPY --chmod=755 fence.py /usr/local/lib/ducter/fence.py
# What chooses and runs Ducter itself, and holds the container up when it keeps dying.
COPY --chmod=755 keep.py /usr/local/lib/ducter/keep.py

# What Docker itself runs in here (the entrypoint, the health check, a line of `docker exec`) runs as root with this
# PATH and HOME, and a task can write /data: the system's own come first, by full path, and curl reads no ~/.curlrc.
# ducter.sh puts /data/.local/bin first for Ducter, once it isn't root any more.
ENV HOME=/data USER=ducter SHELL=/bin/bash LANG=C.UTF-8 \
    PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:/data/.local/bin \
    DUCTER_HOST=0.0.0.0 DUCTER_PORT=7777
WORKDIR /data
EXPOSE 7777
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --start-interval=2s \
  CMD /usr/bin/curl -q -fsS "http://127.0.0.1:$DUCTER_PORT/health" >/dev/null || exit 1
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/ducter", "--container"]
CMD ["up", "--headless"]

# For the updater somebody has put beside it (design/box.md "The updater beside it"): only in this scope,
# only with this label, and only after asking. Exit 75 is "not now". Docker puts an image's labels on its containers.
LABEL com.centurylinklabs.watchtower.scope="ducter" \
      com.centurylinklabs.watchtower.enable="true" \
      com.centurylinklabs.watchtower.lifecycle.pre-check="/usr/local/bin/ducter updater look" \
      com.centurylinklabs.watchtower.lifecycle.pre-update="/usr/local/bin/ducter updater ready" \
      com.centurylinklabs.watchtower.lifecycle.pre-update-timeout="1"

LABEL org.opencontainers.image.title="Ducter" \
      org.opencontainers.image.description="An open-source personal AI on your own computers" \
      org.opencontainers.image.url="https://ducter.ai" \
      org.opencontainers.image.documentation="https://ducter.ai/docs/install" \
      org.opencontainers.image.source="https://github.com/wey-gu/ducter" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.revision="$REVISION"
