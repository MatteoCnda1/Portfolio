#!/usr/bin/env bash
# Tests de portfolio-deploy : faux dépôt GitHub (bare), faux checkout VPS, docker simulé.
# Rien ne touche au vrai Docker ni au VPS : bash deploy/vps/test-portfolio-deploy.sh
set -uo pipefail
SCRIPT=$(realpath "${1:-$(dirname "$0")/portfolio-deploy}")
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
export GIT_CONFIG_GLOBAL=$T/gitconfig GIT_CONFIG_NOSYSTEM=1
git config --global user.name t; git config --global user.email t@t; git config --global init.defaultBranch main
git config --global advice.detachedHead false

mkdir -p "$T/bin"
cat > "$T/bin/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $* (HEAD=$(git rev-parse --short HEAD))" >> "$DOCKER_LOG"
case "$*" in
  "compose config --images") echo portfolio-portfolio ;;
  "compose config --services") echo portfolio ;;
  "compose build --quiet") exit "${STUB_BUILD_FAIL:-0}" ;;
  "compose exec"*) exit "${STUB_HEALTH_FAIL:-0}" ;;
esac
exit 0
EOF
cat > "$T/bin/sleep" <<'EOF'
#!/bin/sh
exit 0
EOF
chmod +x "$T/bin/docker" "$T/bin/sleep"
export PATH="$T/bin:$PATH" DOCKER_LOG=$T/docker.log

git init -q --bare "$T/origin.git"
git clone -q "$T/origin.git" "$T/dev" 2>/dev/null
cd "$T/dev"
mkdir -p src deploy/vps; echo a > src/index.astro; echo FROM > Dockerfile; echo services: > docker-compose.yml; echo x > README.md
git add -A; git commit -qm init; git push -q origin main
git clone -q "$T/origin.git" "$T/vps"
export PORTFOLIO_DIR=$T/vps

pass=0 fail=0
check() { # check <nom> <condition>
  if eval "$2"; then pass=$((pass+1)); echo "ok   $1"; else fail=$((fail+1)); echo "FAIL $1"; echo "     sortie : $(tr '\n' '|' < "$T/out")"; fi
}
deploy() { : > "$DOCKER_LOG"; bash "$SCRIPT" "$@" > "$T/out" 2>&1; rc=$?; }
push() { (cd "$T/dev" && eval "$1" && git add -A && git commit -qm "$2" && git push -q origin main); }
head_vps() { git -C "$T/vps" rev-parse HEAD; }
tip() { git -C "$T/origin.git" rev-parse main; }
held() { cat "$T/vps/.git/deploy/held" 2>/dev/null; }

deploy;                                  check "rien de neuf : sortie 0 silencieuse" '[ $rc = 0 ] && [ ! -s "$T/out" ]'
push 'echo b > src/index.astro' contenu
deploy;                                  check "changement de src/ : déployé" '[ $rc = 0 ] && [ "$(head_vps)" = "$(tip)" ] && grep -q "en ligne" "$T/out"'
push 'echo y >> README.md' doc
deploy;                                  check "*.md à la racine : déployé" '[ $rc = 0 ] && [ "$(head_vps)" = "$(tip)" ]'
before=$(head_vps)
push 'echo "RUN evil" >> Dockerfile' dockerfile
deploy;                                  check "Dockerfile : mis en attente, sortie 1" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ] && [ "$(held)" = "$(tip)" ] && grep -q -- "--approve $(tip)" "$T/out"'
check "en attente : aucun appel à docker" '[ ! -s "$DOCKER_LOG" ]'
deploy;                                  check "passage suivant du minuteur : silencieux" '[ $rc = 0 ] && [ ! -s "$T/out" ] && [ "$(head_vps)" = "$before" ]'
deploy --force;                          check "--force ne vaut pas validation" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ]'
deploy --approve "$before";              check "--approve d'un autre commit : refusé" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ] && grep -q "relire de nouveau" "$T/out"'
deploy --approve deadbeef;               check "--approve d'un commit inconnu : refusé" '[ $rc = 1 ] && grep -q "commit inconnu" "$T/out"'
deploy --approve;                        check "--approve sans SHA : usage" '[ $rc = 2 ]'
reviewed=$(tip)
push 'echo c > src/index.astro' "contenu après"
deploy;                                  check "nouveau commit par-dessus : toujours en attente" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ] && [ "$(held)" = "$(tip)" ]'
deploy --approve "$reviewed";            check "approbation de l'ancien sommet : refusée" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ]'
deploy --approve "$(tip | cut -c1-10)";  check "--approve du sommet (SHA court) : déployé" '[ $rc = 0 ] && [ "$(head_vps)" = "$(tip)" ] && [ -z "$(held)" ] && grep -q "validé à la main : Dockerfile" "$T/out"'

for f in docker-compose.override.yml .env compose.yaml nginx.conf .dockerignore .npmrc; do
  before=$(head_vps)
  push "echo x > $f" "$f"
  deploy;                                check "$f : mis en attente" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ]'
  deploy --approve "$(tip)" >/dev/null
done
before=$(head_vps)
push 'git mv Dockerfile src/Dockerfile.txt' renommage
deploy;                                  check "Dockerfile déplacé dans src/ : mis en attente" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ] && grep -q Dockerfile "$T/out"'
deploy --approve "$(tip)" >/dev/null
push 'mkdir -p deploy/vps && echo z > deploy/vps/README.md && echo z > deploy/vps/portfolio-deploy' deploy
deploy;                                  check "deploy/ : déployé (n'agit qu'après réinstallation)" '[ $rc = 0 ] && [ "$(head_vps)" = "$(tip)" ]'

before=$(head_vps)
push 'echo d > src/index.astro' "build cassé"
STUB_BUILD_FAIL=1 deploy;                check "build raté : retour au commit d'avant, noté" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ] && [ "$(cat "$T/vps/.git/deploy/failed")" = "$(tip)" ]'
deploy;                                  check "commit raté : pas retenté" '[ $rc = 0 ] && [ ! -s "$T/out" ]'

push 'echo e > src/index.astro' "ne répond pas"
STUB_HEALTH_FAIL=1 deploy;               check "santé ratée : retour arrière" '[ $rc = 1 ] && [ "$(head_vps)" = "$before" ]'
check "retour arrière : ancienne config avant de relancer" 'tail -1 "$DOCKER_LOG" | grep -q "compose up -d --force-recreate (HEAD=$(git -C "$T/vps" rev-parse --short "$before"))"'

push 'echo f > src/index.astro' réparé
deploy;                                  check "commit suivant : déployé, mémo effacé" '[ $rc = 0 ] && [ "$(head_vps)" = "$(tip)" ] && [ ! -e "$T/vps/.git/deploy/failed" ]'

echo x >> "$T/vps/src/index.astro"
push 'echo g > src/index.astro' g
deploy;                                  check "checkout modifié sur le VPS : annulé" '[ $rc = 1 ] && grep -q "modifications locales" "$T/out"'
git -C "$T/vps" checkout -q -- .

(cd "$T/dev" && git reset -q --hard HEAD~3 && echo h > src/index.astro && git commit -qam réécrit && git push -q -f origin main)
deploy;                                  check "historique réécrit (force-push) : annulé" '[ $rc = 1 ] && grep -q "historique réécrit" "$T/out"'

echo "--- $pass ok, $fail échec(s)"
[ "$fail" = 0 ]
