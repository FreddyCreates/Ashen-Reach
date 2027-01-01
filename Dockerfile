FROM node:22-alpine
WORKDIR /game
COPY dist ./dist
COPY server ./server
ENV HOST=0.0.0.0 STATE_DIR=/data FLEET_COMBATANT_BUDGET=288
EXPOSE 4178
VOLUME ["/data"]
CMD ["node","server/online.mjs"]
