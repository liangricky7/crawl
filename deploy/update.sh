#!/bin/sh
# Pull the branch the Droplet has checked out (main) and restart.
# It runs as root, so run a root-owned copy, never this file: the crawl user owns the checkout and could rewrite it.
# Install (again whenever this file changes): sudo install -o root -g root -m 755 /opt/crawl/deploy/update.sh /usr/local/sbin/crawl-update
# Then deploy with: sudo crawl-update
set -e
cd /opt/crawl
sudo -u crawl git pull --ff-only
cd backend && sudo -u crawl npm ci
systemctl restart crawl
