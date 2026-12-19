FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --legacy-peer-deps
COPY . .
# Ne pas faire un chown recursif de tout /app (node_modules ~1 Go) : cela
# figeait les rebuilds en etat D. Seuls les repertoires d'ecriture runtime
# doivent appartenir a l'utilisateur non-root node ; le code reste en lecture.
RUN mkdir -p /app/data/uploads /app/backups && chown -R node:node /app/data /app/backups
USER node
EXPOSE 3000
CMD ["./node_modules/.bin/tsx", "server.ts"]
