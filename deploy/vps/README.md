# Déploiement automatique sur le VPS

portfolio.rudylink.eu est servi par le conteneur Docker/nginx du VPS (`/opt/apps/portfolio/Portfolio`),
pas par Vercel. Le VPS se met à jour tout seul : toutes les 2 minutes, `portfolio-deploy.timer`
regarde si `main` a avancé sur GitHub et, si oui, reconstruit et relance le conteneur. Une PR
fusionnée est en ligne en 2 à 5 minutes, build compris.

Le VPS tire les changements avec sa clé de déploiement GitHub (en lecture seule) : rien n'entre
depuis l'extérieur, pas de secret dans GitHub, pas de runner (le dépôt est public).

## Ce que fait `portfolio-deploy`

1. `git fetch` ; rien à faire si le checkout est déjà au niveau d'`origin/main`.
2. Met en attente tout changement hors du contenu du site (voir plus bas).
3. Avance en fast-forward, construit l'image, recrée le conteneur.
4. Vérifie que nginx répond dans le conteneur.

Si le build ou la vérification échoue, la config, le commit et l'image précédents sont remis en
place : le site reste en ligne. Le commit fautif est noté dans `.git/deploy/failed` et n'est pas
retenté tant qu'aucun nouveau commit n'arrive sur `main`. Le déploiement s'annule si le checkout
n'est pas sur `main`, contient des modifications locales ou si l'historique de `main` a été réécrit.

## Ce qui part tout seul, ce qui attend une relecture

Pousser sur `main` revient à faire tourner du code sur le VPS. Le minuteur ne déploie donc seul
que le **contenu du site** : `src/`, `public/`, `package.json`, `package-lock.json`,
`astro.config.mjs`, `tsconfig.json`, `eslint.config.js`, `.gitignore`, les `*.md`, `.ai/`,
`.claude/` et `deploy/` (sans effet tant qu'il n'est pas réinstallé, voir plus bas). Ces fichiers
ne servent qu'à construire des pages statiques, et le build ne peut pas sortir de sa boîte : les
paquets npm sont téléchargés sans exécuter de script d'installation, puis le code du dépôt tourne
**sans réseau** (voir `Dockerfile`).

Tout le reste décide de ce qui tourne sur le VPS et comment : `Dockerfile`, `.dockerignore`,
`docker-compose*.yml` (un `docker-compose.override.yml` serait lu tout seul), `.env` (peut changer
de fichier compose), `nginx.conf` (un `proxy_pass` publierait les services internes), et tout
fichier absent de la liste ci-dessus. Un tel commit est mis **en attente** : le site reste sur la version
en ligne, le journal donne la commande de relecture et celle de validation.

```bash
journalctl -u portfolio-deploy -n 20             # quoi, et les deux commandes à lancer
cd /opt/apps/portfolio/Portfolio
git fetch && git diff HEAD origin/main --stat    # relire ce qui va partir
git diff HEAD origin/main -- Dockerfile docker-compose.yml nginx.conf
sudo -u debian portfolio-deploy --approve <SHA d'origin/main relu>
```

La validation vaut pour un commit précis : si `main` a encore bougé entre la relecture et
`--approve`, le script refuse et il faut relire de nouveau. `--force` ne vaut pas validation.

`main` est protégée sur GitHub (PR obligatoire, statut `Vercel` vert, pas de push direct ni de
réécriture d'historique) : c'est la première barrière, la relecture sur le VPS la seconde, pour
le cas où un jeton GitHub fuirait.

## Suivre et intervenir

```bash
journalctl -u portfolio-deploy -n 50            # derniers déploiements
systemctl list-timers portfolio-deploy.timer    # prochain passage
sudo systemctl start portfolio-deploy           # vérifier maintenant sans attendre
sudo -u debian portfolio-deploy --force         # reconstruire même sans nouveau commit
sudo systemctl disable --now portfolio-deploy.timer   # suspendre les déploiements
```

## Installer ou mettre à jour (depuis le checkout du VPS)

```bash
cd /opt/apps/portfolio/Portfolio
sudo install -m 755 deploy/vps/portfolio-deploy /usr/local/sbin/portfolio-deploy
sudo install -m 644 deploy/vps/portfolio-deploy.service deploy/vps/portfolio-deploy.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now portfolio-deploy.timer
```

Le script est copié dans `/usr/local/sbin` : une modification dans le dépôt ne prend effet
qu'après cette réinstallation. Relire `git diff` du dossier `deploy/` avant de réinstaller.

## Tester le script

```bash
bash deploy/vps/test-portfolio-deploy.sh
```

Faux dépôt GitHub, faux checkout et Docker simulé : rien ne touche au vrai Docker ni au VPS.
