---
name: reinit-nextcloud
description: >-
  Reinitialize the local Nextcloud instance in /var/www/html from scratch
  without re-running the container entrypoint. Use when the user asks to
  reset, wipe, or reinitialize the Nextcloud instance or database.
---

# Reinitialize Local Nextcloud Instance

Follow this runbook to cleanly reset and reinstall the Nextcloud instance in
`/var/www/html` while Apache and cron are already running.

> **Important**: Do **not** execute `/usr/local/bin/bootstrap.sh` directly—it is
> the container entrypoint and will spawn duplicate `cron`/`tail` processes and
> attempt to start Apache again.

## Steps

1. **Reset data and configuration**
   Clear `/var/www/html/data` (including dotfiles) and restore `config.php` from
   `/root/default.config.php`:
   ```bash
   rm -rf /var/www/html/data/* /var/www/html/data/.[!.]* /var/www/html/data/..?*
   rm -f /var/www/html/config/config.php /var/www/html/config/apcu.config.php /var/www/html/config/redis.config.php
   cp /root/default.config.php /var/www/html/config/config.php
   chown -R www-data:www-data /var/www/html/data /var/www/html/config/config.php /var/www/html/apps-writable
   chown www-data:www-data /var/www/html/config
   touch /var/www/html/data/nextcloud.log
   chown www-data:www-data /var/www/html/data/nextcloud.log
   ```

2. **Run fresh installation**
   Use `-d memory_limit=-1` because `/root/default.config.php` enables
   `'profiler' => true`, which can otherwise hit the 512M memory limit while
   writing the install profile after installation succeeds:
   ```bash
   sudo -E -u www-data php -d memory_limit=-1 /var/www/html/occ maintenance:install \
     --admin-user=admin --admin-pass=admin --database="${SQL:-sqlite}"
   ```
   Verify installation with `sudo -E -u www-data php /var/www/html/occ status`
   (`installed: true`).

3. **Apply container configuration, default users, and hooks**
   ```bash
   set -e
   OCC() { sudo -E -u www-data php /var/www/html/occ "$@"; }

   OCC app:disable password_policy || true
   OCC config:system:set lookup_server --value=""

   if [ "$WITH_REDIS" != "NO" ]; then
     cp /root/redis.config.php /var/www/html/config/
   else
     cp /root/apcu.config.php /var/www/html/config/
   fi

   INTERNAL_IP_ADDRESS=$(ip a show type veth | grep -o "inet [0-9]*\.[0-9]*\.[0-9]*\.[0-9]*" | grep -o "[0-9]*\.[0-9]*\.[0-9]*\.[0-9]*" || true)
   NEXTCLOUD_TRUSTED_DOMAINS="${NEXTCLOUD_TRUSTED_DOMAINS:-nextcloud} ${VIRTUAL_HOST} ${INTERNAL_IP_ADDRESS} localhost"
   IDX=1
   for DOMAIN in $NEXTCLOUD_TRUSTED_DOMAINS; do
     [ -n "$DOMAIN" ] && OCC config:system:set trusted_domains "$IDX" --value="$DOMAIN" && IDX=$((IDX + 1))
   done

   TRUSTED_PROXY=$(ip a show type veth | awk '/scope global/ {print $2}' || true)
   [ -n "$TRUSTED_PROXY" ] && OCC config:system:set trusted_proxies 0 --value="$TRUSTED_PROXY"

   OCC dav:sync-system-addressbook
   OCC background:cron
   sudo -E -u www-data php /var/www/html/cron.php

   OCC user:setting admin settings email admin@example.net
   for u in nextcloud user1 user2 user3 user4 user5 user6 jane john alice bob; do
     OC_PASS="$u" sudo -E -u www-data php /var/www/html/occ user:add --password-from-env "$u"
   done

   [ -e /shared/hooks/after-install.sh ] && bash /shared/hooks/after-install.sh
   ```

4. **Reload Apache and verify**
   Flush APCu/opcache with a graceful reload and check both HTTP and CLI status:
   ```bash
   pkill -USR1 apache2
   sleep 1
   curl -s http://localhost/status.php
   sudo -E -u www-data php /var/www/html/occ status
   ```
   Confirm `installed: true`, `maintenance: false`, and `needsDbUpgrade: false`.
