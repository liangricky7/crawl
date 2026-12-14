#!/bin/sh
# Deploy main: match the Droplet's checkout to GitHub's main, reinstall, restart.
# It runs as root, so run a root-owned copy, never this file: the crawl user owns the checkout and could rewrite it.
# Install (again whenever this file changes): sudo install -o root -g root -m 755 /opt/crawl/deploy/update.sh /usr/local/sbin/crawl-update
# Then deploy with: sudo crawl-update. CI runs it too after every push to main (the deploy job in .github/workflows/ci.yml).
set -e
cd /opt/crawl
# -f -B: always exactly origin/main, whatever branch or local edits the checkout had
sudo -u crawl git fetch -q origin
sudo -u crawl git checkout -q -f -B main origin/main
cd backend && sudo -u crawl npm ci --no-audit --no-fund
systemctl restart crawl
echo "deployed $(sudo -u crawl git rev-parse --short HEAD)"
