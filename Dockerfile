FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY *.ts tsconfig.json ./
RUN npm run build && npm prune --omit=dev
FROM node:24-alpine
WORKDIR /app
RUN mkdir data && chown node data
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY package.json .
COPY public public
ENV HOST=0.0.0.0 PORT=3100
USER node
CMD ["node","dist/server.js"]
