# Deploy PredicX to AWS EC2

This guide deploys the Docker Compose application to an Ubuntu EC2 instance.

## 1. Launch EC2

1. AWS Console > EC2 > Instances > Launch instance.
2. Name it predicx-production.
3. Select Ubuntu Server LTS (22.04 or 24.04).
4. Start with at least 2 vCPUs, 8 GB RAM, and 30 GB EBS storage.
5. Create or select an SSH key pair and securely save its private PEM key.
6. Allocate and associate an Elastic IP so the server address remains stable.

Create an EC2 security group with only these inbound rules:

| Type | Port | Source |
| --- | ---: | --- |
| SSH | 22 | Your public IP only |
| HTTP | 80 | 0.0.0.0/0 |
| HTTPS | 443 | 0.0.0.0/0, after TLS setup |

Never publicly open PostgreSQL (5432), Redis (6379), FastAPI (8000), frontend (5173), or MLflow (5000). Nginx is the public entry point.

## 2. Connect to EC2

On your computer:

~~~bash
chmod 400 /path/to/predicx-key.pem
ssh -i /path/to/predicx-key.pem ubuntu@<EC2_ELASTIC_IP>
~~~

Replace <EC2_ELASTIC_IP> with the instance Elastic IP.

## 3. Install Docker and Git

Run the following on EC2:

~~~bash
sudo apt update
sudo apt install -y ca-certificates curl git

sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
$(. /etc/os-release && echo \"${UBUNTU_CODENAME:-$VERSION_CODENAME}\") stable" | \
sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
exit
~~~

Reconnect, then verify:

~~~bash
ssh -i /path/to/predicx-key.pem ubuntu@<EC2_ELASTIC_IP>
docker --version
docker compose version
docker run hello-world
~~~

## 4. Clone and Configure PredicX

~~~bash
git clone <YOUR_GITHUB_REPOSITORY_URL> ~/predicx
cd ~/predicx
cp .env.example .env
chmod 600 .env
nano .env
~~~

Set these values in .env:

~~~env
POSTGRES_PASSWORD=<long-random-password>
SECRET_KEY=<long-random-jwt-secret>
FRONTEND_ORIGIN=http://<EC2_ELASTIC_IP>
VITE_API_BASE_URL=/api
~~~

Generate secure values:

~~~bash
openssl rand -base64 32
openssl rand -hex 32
~~~

Use the generated password for POSTGRES_PASSWORD and the generated hex value for SECRET_KEY.

## 5. Keep Internal Services Private

Before starting production, edit docker-compose.yml:

- Keep Nginx exposed with 80:80.
- Remove ports mappings for postgres, redis, backend, frontend, and mlflow.

Containers still communicate through the internal Docker network. Nginx forwards / to the frontend, /api/ to FastAPI, and /mlflow/ to MLflow.

## 6. Build and Start

~~~bash
cd ~/predicx
docker compose up -d --build
docker compose ps
docker compose logs -f --tail=100
~~~

## 7. Verify Deployment

On EC2:

~~~bash
curl http://localhost/api/health
~~~

Expected response:

~~~json
{"status":"ok"}
~~~

Open these URLs in your browser:

| URL | Expected result |
| --- | --- |
| http://<EC2_ELASTIC_IP> | PredicX frontend |
| http://<EC2_ELASTIC_IP>/api/docs | FastAPI API docs |
| http://<EC2_ELASTIC_IP>/mlflow/ | MLflow UI |

## 8. Add a Domain and HTTPS

1. Create an A record such as app.example.com pointing to the Elastic IP.
2. Change FRONTEND_ORIGIN in .env to https://app.example.com.
3. Configure TLS with an Application Load Balancer plus AWS Certificate Manager, or Certbot with Nginx.
4. Add the HTTPS security-group rule on port 443.
5. Rebuild after changes:

~~~bash
cd ~/predicx
docker compose up -d --build
~~~

Use HTTPS before real users access the application, because browsers send JWTs on protected requests.

## 9. Enable GitHub Actions Deployment

The workflow in .github/workflows/ci.yml tests, builds, and deploys pushes to main.

In GitHub, open Settings > Secrets and variables > Actions, then add:

| Secret | Value |
| --- | --- |
| EC2_HOST | Elastic IP or domain |
| SSH_PRIVATE_KEY | Full contents of the private PEM key |

The server already needs the matching public key in ~/.ssh/authorized_keys; the key selected during EC2 launch is added automatically.

After successful tests, the workflow runs:

~~~bash
cd ~/predicx
git pull origin main
docker compose up -d --build
~~~

Keep .env only on the EC2 server; never commit it.

## 10. Operations and Troubleshooting

~~~bash
# Service state
docker compose ps

# Backend logs
docker compose logs -f backend

# Restart one service
docker compose restart backend

# Manual update
git pull origin main
docker compose up -d --build

# Stop containers without deleting data
docker compose down
~~~

Do not use docker compose down -v unless you intentionally want to delete PostgreSQL, datasets, models, and MLflow artifact volumes.

| Problem | Check |
| --- | --- |
| Website does not open | EC2 runs, Elastic IP is correct, port 80 is allowed, and Nginx is running. |
| API returns 502 | Run docker compose logs backend; verify PostgreSQL is healthy. |
| Login fails after restart | Ensure .env contains a persistent SECRET_KEY. |
| Database connection fails | Verify POSTGRES_PASSWORD and inspect docker compose logs postgres. |
| Disk fills up | Check docker system df, storage volumes, uploaded CSVs, models, and MLflow artifacts. |
| GitHub deployment fails | Verify GitHub secrets, SSH security rule, key formatting, and Actions logs. |

## 11. Production Checklist

- [ ] Elastic IP attached.
- [ ] SSH restricted to your IP.
- [ ] Only ports 80/443 are public.
- [ ] Strong POSTGRES_PASSWORD and SECRET_KEY are stored in .env.
- [ ] .env is not in Git.
- [ ] PostgreSQL, Redis, FastAPI, and MLflow are private.
- [ ] HTTPS is enabled.
- [ ] Docker volumes are backed up.
- [ ] docker compose ps and /api/health are healthy.

