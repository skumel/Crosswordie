# Deploying Crosswordie Web Edition to Your Server

Crosswordie's web edition (`web/`) is **100% self-contained** and uses **zero external npm packages**—any server with **Node.js 18+** (or Docker) can run it immediately without a build step.

The Android app (`app/`) remains completely untouched.

---

## 1. Files to Copy to Your Server

Copy the entire `web/` folder contents to `/opt/crosswordie` on your Linux server (do **not** need `app/`, `gradle/`, or `.apk` files):

```text
/opt/crosswordie/                  <-- Copy everything inside web/ here
├── server.js                      # Main HTTP + REST API game server
├── package.json                   # App manifest (no external dependencies)
├── Dockerfile                     # Optional Docker container build file
├── data/
│   ├── words_target.txt           # Curated target dictionary
│   └── words_valid.txt            # Expanded valid guess dictionary
├── engine/
│   ├── rng.js                     # 64-bit deterministic seeded RNG
│   ├── wordIndex.js               # Dictionary index + plural/inflection stemmer
│   ├── gridTemplates.js           # 5x5 & 6x6 clueless crossword templates
│   ├── wordleEvaluator.js         # Wordle tile & keyboard evaluator
│   ├── crosswordGenerator.js      # CSP backtracking crossword generator
│   └── cascadeEngine.js           # Cascade hook, hints, scoring & anti-cheat sanitizer
├── store/
│   └── playerStore.js             # Atomic server-side player stats & board persistence
├── public/
│   ├── index.html                 # Web app shell
│   ├── styles.css                 # Slate & Emerald responsive theme
│   ├── app.js                     # Browser UI + touch & desktop keyboard controller
│   └── favicon.svg                # Browser tab icon
└── deploy/
    ├── crosswordie.service        # Linux systemd background service unit
    └── nginx-crosswordie.conf     # Nginx reverse proxy config
```

### Quick Upload Command (from PowerShell on Windows)
```powershell
scp -r c:\Users\skume\projects\Crosswordie\web\* user@YOUR_SERVER_IP:/tmp/crosswordie-upload
```

---

## 2. Linux VPS Setup (Ubuntu / Debian + systemd + Nginx)

SSH into your server and run:

```bash
# 1. Install Node.js (if not already installed)
sudo apt update && sudo apt install -y nodejs nginx

# 2. Place game files in /opt/crosswordie and create persistent save directory
sudo mkdir -p /opt/crosswordie /var/lib/crosswordie
sudo cp -r /tmp/crosswordie-upload/* /opt/crosswordie/
sudo chown -R www-data:www-data /opt/crosswordie /var/lib/crosswordie

# 3. Install & start the systemd service (runs 24/7 and restarts on reboot)
sudo cp /opt/crosswordie/deploy/crosswordie.service /etc/systemd/system/crosswordie.service
sudo systemctl daemon-reload
sudo systemctl enable --now crosswordie
sudo systemctl status crosswordie
```

### Expose Through Nginx (Port 80 / 443 HTTPS)
```bash
sudo cp /opt/crosswordie/deploy/nginx-crosswordie.conf /etc/nginx/sites-available/crosswordie
# Edit server_name in /etc/nginx/sites-available/crosswordie to match your domain or IP
sudo ln -s /etc/nginx/sites-available/crosswordie /etc/nginx/sites-enabled/crosswordie
sudo nginx -t && sudo systemctl reload nginx

# Optional free HTTPS certificate with Let's Encrypt:
# sudo apt install -y certbot python3-certbot-nginx
# sudo certbot --nginx -d crosswordie.yourdomain.com
```

### Hosting Under a Subpath (e.g. `https://yourdomain.com/crosswordie/`)
1. Add `Environment=BASE_PATH=/crosswordie` in `/etc/systemd/system/crosswordie.service` and run `sudo systemctl daemon-reload && sudo systemctl restart crosswordie`.
2. Uncomment **Option B** in `nginx-crosswordie.conf` (note the trailing slash on `/crosswordie/`).

---

## 3. Alternative: Run With Docker

If your server uses Docker:

```bash
cd /opt/crosswordie
docker build -t crosswordie-web .
docker run -d \
  --name crosswordie \
  --restart unless-stopped \
  -p 3000:3000 \
  -v crosswordie_saves:/app/storage \
  crosswordie-web
```

---

## 4. Run Locally on Your Windows PC to Test

```powershell
cd c:\Users\skume\projects\Crosswordie\web
node server.js
```
Then open `http://localhost:3000` in any browser.
