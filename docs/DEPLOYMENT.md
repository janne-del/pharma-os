# Production deployment

## 1. Server prerequisites
- Linux server (2 vCPU / 4 GB RAM is plenty for a single pharmacy), Node.js 22 LTS, PostgreSQL 14–16 (+ `pg_dump`).
- A reverse proxy with TLS (Nginx/Caddy). The app must be served over **HTTPS** (session cookies are `Secure`).
- Server time zone or `TZ=Africa/Cairo` in the environment.

## 2. Database
```bash
sudo -u postgres psql -c "CREATE USER pharma WITH PASSWORD '<strong-random>';"
sudo -u postgres psql -c "CREATE DATABASE pharma_os OWNER pharma;"
```
Restrict `pg_hba.conf` to local connections (or the app host only). Do not expose PostgreSQL to the internet.

## 3. Application
```bash
git clone <repo> /srv/pharma-os && cd /srv/pharma-os
npm ci
cp .env.example .env && chmod 600 .env     # set DATABASE_URL, APP_URL, TZ, BACKUP_DIR, UPLOAD_DIR
npm run db:migrate
SEED_OWNER_PASSWORD='<temporary>' npm run db:seed   # owner must change it at first login
npm run build
```

## 4. Processes (systemd example)
`/etc/systemd/system/pharma-os.service`
```ini
[Unit]
Description=PHARMA OS
After=network.target postgresql.service
[Service]
WorkingDirectory=/srv/pharma-os
EnvironmentFile=/srv/pharma-os/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/npm run start
Restart=always
User=pharma
[Install]
WantedBy=multi-user.target
```
Create `pharma-os-jobs.service` the same way with `ExecStart=/usr/bin/npm run jobs` (alerts, expiry marking, scheduled backups).

## 5. Reverse proxy (Nginx)
```nginx
server {
  listen 443 ssl http2;
  server_name pharmacy.example.com;
  ssl_certificate     /etc/letsencrypt/live/pharmacy.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/pharmacy.example.com/privkey.pem;
  client_max_body_size 6m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto https;
  }
}
```
The app reads the client IP from `X-Forwarded-For` (rate limiting & audit), so only run it behind a proxy you control.

## 6. Upgrades
```bash
git pull && npm ci && npm run db:migrate && npm run build && systemctl restart pharma-os pharma-os-jobs
```
Always take a backup before migrating (`npm run backup`).

## 7. Hardware
- **Barcode scanners**: any USB/Bluetooth scanner in keyboard-wedge mode (sends code + Enter) works in the POS search box.
- **Receipt printers**: 80 mm or 58 mm thermal printers installed as OS printers; the receipt view sets the page size (Settings → POS → receipt width) and opens the print dialog. Enable "silent/kiosk printing" in the browser if desired.
- **PDF**: every print view can be saved as PDF via the browser's print dialog.

## 8. Go-live checklist
- [ ] HTTPS enforced, `.env` permissions 600, strong DB password
- [ ] Owner password changed; staff accounts created with least-privilege roles
- [ ] Settings reviewed (pharmacy info, tax no., payment methods, discount limits, approval thresholds, expiry windows)
- [ ] Jobs service running; first scheduled backup verified; off-site encrypted copy configured (see BACKUP_RECOVERY.md)
- [ ] Restore test performed
- [ ] Regulatory review of controlled-medicine record keeping for your license
