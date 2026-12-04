# Imagen del backend (ECS Fargate, Render o cualquier runtime de contenedores).
# Node 24 LTS sobre Alpine (musl). sharp y bcrypt traen binarios precompilados para linux-musl
# (x64 y arm64): `npm ci` los toma del package-lock sin compilar nada.
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000

# Dependencias primero (cache). Sin devDependencies (sqlite3, jest...).
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force \
    && node -e "require('sharp'); require('bcrypt'); console.log('sharp y bcrypt OK en', process.platform, process.arch)"

# CA de Amazon RDS (todas las regiones) para verificar el certificado de la base:
# en la task definir DB_SSL_CA=/app/certs/rds-global-bundle.pem
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /app/certs/rds-global-bundle.pem

COPY --chown=node:node . .

# Sin root
USER node

EXPOSE 3000
# Forma exec: node es el PID 1 y recibe SIGTERM directo (server.js cierra limpio).
# El health check lo hace el ALB (GET /health); ECS ignora HEALTHCHECK del Dockerfile.
CMD ["node", "server.js"]
