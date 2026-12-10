FROM node:22-alpine
WORKDIR /game
COPY dist ./dist
COPY server ./server
ENV HOST=0.0.0.0
EXPOSE 4178
CMD ["node","server/local.mjs"]
