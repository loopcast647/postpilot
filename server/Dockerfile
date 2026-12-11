FROM node:18-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
RUN mkdir -p data/media
EXPOSE 3000
CMD ["node", "server.js"]
