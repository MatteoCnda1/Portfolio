# Directives agents — Portfolio

Règles de collaboration pour les agents (Claude / Gemini) sur le portfolio **Portfolio** (site Astro / TypeScript).

---

## 📍 0. Contexte vivant (lire en premier)

L'état **dynamique** du projet (focus, en cours, décisions) est maintenu dans
**[`.ai/STATE.md`](.ai/STATE.md)** pour éviter de le re-dériver — et donc de rebrûler des %
de session — à chaque conversation. Il est importé ici :

@.ai/STATE.md

Les skills à utiliser selon la tâche (dont `grill-me`) sont listées dans
[`.ai/SKILLS.md`](.ai/SKILLS.md), importé ci-dessous :

@.ai/SKILLS.md

Convention complète dans [`.ai/README.md`](.ai/README.md). En fin de session, rafraîchir
l'état : `bash .ai/ctx.sh` (ou la commande `/handoff` sous Claude Code).

---

## 🧱 Stack
- Front : **Astro** + **TypeScript** (`astro.config.mjs`, `src/`).
- Build : `npm run build` (sortie `dist/`).
- Déploiement : `Dockerfile` + `nginx.conf` (`docker-compose.yml`) sur le VPS, **automatique après chaque
  fusion dans `main`** (minuteur `portfolio-deploy`, voir [`deploy/vps/README.md`](deploy/vps/README.md)).
  Seul le contenu du site part tout seul : un changement de `Dockerfile`, `docker-compose*.yml`, `.env`,
  `nginx.conf` ou de tout fichier hors liste attend `portfolio-deploy --approve` sur le VPS.
  Vercel ne sert que les prévisualisations : portfolio.rudylink.eu pointe vers le VPS.
- `main` est protégée : passage par une PR et statut `Vercel` vert obligatoires, pas de push direct.

<!-- Ajoute ici les règles statiques du projet (workflow git, conventions, contraintes). -->
