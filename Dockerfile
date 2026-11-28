# 1) Build du site statique Astro
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Le seul pas qui a besoin du réseau ne fait que télécharger (intégrité vérifiée par le lockfile) :
# aucun script d'installation n'est exécuté.
RUN npm ci --ignore-scripts
COPY . .
# Le code du dépôt (config Astro, composants) ne tourne que sans réseau : un build ne peut ni
# joindre les autres services du VPS ou du tailnet, ni rien envoyer dehors.
RUN --network=none npm run build

# 2) Service par nginx
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
