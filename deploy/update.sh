#!/bin/sh
# Deploy a commit of main: match the Droplet's checkout to it, reinstall, restart.
# It runs as root, so run a root-owned copy, never this file: the crawl user owns the checkout and could rewrite it.
# Install (again whenever this file changes): sudo install -o root -g root -m 755 /opt/crawl/deploy/update.sh /usr/local/sbin/crawl-update
# By hand: sudo crawl-update (deploys the newest main).
# From CI (the deploy job in .github/workflows/ci.yml): root's /root/.ssh/authorized_keys holds the CI key as one line,
#   restrict,command="/usr/local/sbin/crawl-update" ssh-ed25519 AAAA... github-deploy
# so that key runs only this script, and the commit CI tested arrives as SSH_ORIGINAL_COMMAND.
set -e
cd /opt/crawl
sudo -u crawl git fetch -q origin
sha=${SSH_ORIGINAL_COMMAND:-$(sudo -u crawl git rev-parse origin/main)}
# whoever holds the key picks this value: a full commit ID that's on main, nothing else
case $sha in *[!0-9a-f]*|'') echo "not a commit ID" >&2; exit 1;; esac
[ ${#sha} -eq 40 ] || { echo "not a full commit ID" >&2; exit 1; }
sudo -u crawl git merge-base --is-ancestor "$sha" origin/main || { echo "$sha is not on main" >&2; exit 1; }
# -f: always exactly that commit, whatever branch or local edits the checkout had
sudo -u crawl git checkout -q -f -B main "$sha"
# ponytail: if npm ci fails here, the new code sits on disk with partial modules until the next good deploy; the running
# process is unaffected, but a crash or reboot before then won't start. Install into a fresh folder and swap if that bites.
cd backend && sudo -u crawl npm ci --no-audit --no-fund
systemctl restart crawl
echo "deployed ${sha%"${sha#???????}"}"
