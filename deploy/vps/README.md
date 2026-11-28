# Déploiement automatique sur le VPS

portfolio.rudylink.eu est servi par le conteneur Docker/nginx du VPS (`/opt/apps/portfolio/Portfolio`),
pas par Vercel. Le VPS se met à jour tout seul : toutes les 2 minutes, `portfolio-deploy.timer`
regarde si `main` a avancé sur GitHub et, si oui, reconstruit et relance le conteneur. Une PR
fusionnée est en ligne en 2 à 5 minutes, build compris.

Le VPS tire les changements avec sa clé de déploiement GitHub : rien n'entre depuis l'extérieur,
pas de secret dans GitHub, pas de runner (le dépôt est public).

## Ce que fait `portfolio-deploy`

1. `git fetch` ; rien à faire si le checkout est déjà au niveau d'`origin/main`.
2. Avance en fast-forward, construit l'image, recrée le conteneur.
3. Vérifie que nginx répond dans le conteneur.

Si le build ou la vérification échoue, l'image et le commit précédents sont remis en place : le
site reste en ligne. Le commit fautif est noté dans `.git/deploy/failed` et n'est pas retenté
tant qu'aucun nouveau commit n'arrive sur `main`. Le déploiement s'annule si le checkout n'est
pas sur `main` ou contient des modifications locales.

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
qu'après cette réinstallation.
