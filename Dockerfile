FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir private && chown node:node private
COPY server.js xlsx.js ./
COPY public ./public
COPY cloud/confirmation.js ./cloud/confirmation.js
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node","server.js"]
