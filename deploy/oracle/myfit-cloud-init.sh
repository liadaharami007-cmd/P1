#!/bin/bash
# MY FIT / P1 — התקנה אוטומטית על שרת Oracle Cloud (Always Free, Ubuntu 24.04).
# מדביקים את כל הקובץ בשדה "Cloud-init script" ביצירת השרת. ממלאים רק את 3 השורות הראשונות.
# בסוף: האפליקציה זמינה ב-https://<IP-עם-מקפים>.sslip.io/fit (תעודת HTTPS חינמית אוטומטית).

GH_TOKEN="הדבק_כאן_את_טוקן_GITHUB"          # טוקן קריאה בלבד למאגר P1
WHOOP_ID="הדבק_כאן_Client_ID_של_WHOOP"
WHOOP_SECRET="הדבק_כאן_Client_Secret_של_WHOOP"
# לא חובה (אפשר להוסיף אחר כך בקובץ /etc/p1.env):
GEMINI_KEY=""
FDC_KEY=""

set -euxo pipefail
exec > /var/log/myfit-install.log 2>&1
export DEBIAN_FRONTEND=noninteractive

# זיכרון: שרת חינמי קטן (1GB) — מוסיפים swap כדי שההתקנה לא תיפול
if [ ! -f /swapfile ]; then fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi

apt-get update -y
apt-get install -y python3-venv python3-pip git caddy iptables-persistent

# חומת האש של תמונת Oracle חוסמת הכל חוץ מ-SSH — פותחים 80 ו-443 (צריך לפתוח גם ב-Security List בקונסול)
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
netfilter-persistent save

# הקוד
useradd -r -m -d /opt/p1home p1 || true
rm -rf /opt/p1
git clone --depth 1 -b claude/affectionate-faraday-wg6t1c "https://x-access-token:${GH_TOKEN}@github.com/liadaharami007-cmd/P1.git" /opt/p1
git -C /opt/p1 remote set-url origin https://github.com/liadaharami007-cmd/P1.git   # הטוקן לא נשאר בקוד
python3 -m venv /opt/p1/.venv
/opt/p1/.venv/bin/pip install --no-cache-dir -r /opt/p1/requirements.txt
mkdir -p /var/lib/p1 && chown -R p1:p1 /var/lib/p1 /opt/p1

# כתובת: IP ציבורי → שם דומיין חינמי של sslip.io
IP=$(curl -s https://ifconfig.me || curl -s https://api.ipify.org)
DOMAIN="${IP//./-}.sslip.io"

# הגדרות וסודות — רק בקובץ הזה, נגיש ל-root ולשירות בלבד
umask 077
cat > /etc/p1.env <<EOF
P1_DATA_DIR=/var/lib/p1
P1_DB_PATH=/var/lib/p1/p1.db
P1_SECRET_KEY=$(openssl rand -hex 32)
P1_COOKIE_SECURE=1
P1_ALLOW_SIGNUP=1
P1_RUN_WORKER=1
P1_WHOOP_CLIENT_ID=${WHOOP_ID}
P1_WHOOP_CLIENT_SECRET=${WHOOP_SECRET}
GEMINI_API_KEY=${GEMINI_KEY}
FDC_API_KEY=${FDC_KEY}
EOF
chown root:p1 /etc/p1.env && chmod 640 /etc/p1.env

cat > /etc/systemd/system/p1.service <<'EOF'
[Unit]
Description=P1 / MY FIT
After=network.target
[Service]
User=p1
WorkingDirectory=/opt/p1
EnvironmentFile=/etc/p1.env
ExecStart=/opt/p1/.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF

cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
    redir / /fit/
    reverse_proxy 127.0.0.1:8000
}
EOF

# גיבוי יומי של בסיס הנתונים (7 עותקים אחרונים)
cat > /etc/cron.daily/p1-backup <<'EOF'
#!/bin/sh
mkdir -p /var/lib/p1/backups && sqlite3 /var/lib/p1/p1.db ".backup /var/lib/p1/backups/p1-$(date +%F).db" 2>/dev/null || cp /var/lib/p1/p1.db /var/lib/p1/backups/p1-$(date +%F).db
ls -1t /var/lib/p1/backups/*.db | tail -n +8 | xargs -r rm --
EOF
chmod +x /etc/cron.daily/p1-backup
apt-get install -y sqlite3 || true

systemctl daemon-reload
systemctl enable --now p1
systemctl restart caddy
echo "https://${DOMAIN}/fit" > /root/myfit-url.txt
echo "MY FIT ready: https://${DOMAIN}/fit"
