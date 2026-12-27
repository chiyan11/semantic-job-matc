FROM node:22-alpine AS web-builder
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM golang:1.27.5-alpine AS server-builder
ENV CGO_ENABLED=0
RUN go install -tags='no_sqlite3,no_mysql,no_mssql,no_clickhouse,no_libsql,no_vertica,no_ydb' \
    github.com/pressly/goose/v3/cmd/goose@v3.29.0
WORKDIR /app/server
COPY server/go.mod server/go.sum ./
RUN go mod download
COPY server/ ./
COPY --from=web-builder /app/web/dist ./internal/webui/dist/
RUN go build -mod=readonly -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=server-builder /out/server /app/server
COPY --from=server-builder /go/bin/goose /app/goose
COPY server/migrations /app/migrations
COPY --chmod=755 server/docker-entrypoint.sh /app/docker-entrypoint.sh
USER 65532:65532
ENV SERVER_HOST=0.0.0.0
EXPOSE 18080
ENTRYPOINT ["/app/docker-entrypoint.sh"]
