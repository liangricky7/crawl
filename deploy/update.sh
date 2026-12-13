#!/bin/sh
# Ship the latest main. On the Droplet: sudo /opt/crawl/deploy/update.sh
set -e
cd /opt/crawl
sudo -u crawl git pull --ff-only
cd backend && sudo -u crawl npm ci
systemctl restart crawl
