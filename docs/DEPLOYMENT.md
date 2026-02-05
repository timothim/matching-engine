# Deployment Guide

This guide explains how to deploy the Trading Engine to make it accessible online.

## Architecture for Deployment

```
┌─────────────────┐     ┌─────────────────┐
│    Vercel       │────▶│    Railway      │
│   (Frontend)    │     │   (Backend)     │
│   Next.js       │ WS  │ FastAPI + C++   │
└─────────────────┘     └─────────────────┘
```

## Option 1: One-Click Deploy

### Deploy Backend to Railway

1. Click the button below:

   [![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/new/template?template=https://github.com/YOUR_USERNAME/matching-engine)

2. Railway will automatically:
   - Build the C++ engine using the Dockerfile
   - Deploy the FastAPI gateway
   - Provide a public URL (e.g., `https://matching-engine-xxx.railway.app`)

3. Note your Railway URL for the next step.

### Deploy Frontend to Vercel

1. Click the button below:

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/YOUR_USERNAME/matching-engine&project-name=trading-engine&root-directory=frontend)

2. Configure environment variables:
   - `NEXT_PUBLIC_API_URL`: Your Railway URL (e.g., `https://matching-engine-xxx.railway.app`)
   - `NEXT_PUBLIC_WS_URL`: Your Railway WebSocket URL (e.g., `wss://matching-engine-xxx.railway.app/ws`)

3. Deploy!

## Option 2: Manual Deployment

### Backend (Railway CLI)

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login
railway login

# Initialize project
cd /path/to/matching-engine
railway init

# Deploy
railway up
```

### Frontend (Vercel CLI)

```bash
# Install Vercel CLI
npm install -g vercel

# Login
vercel login

# Deploy
cd frontend
vercel --prod
```

## Option 3: Docker Compose on VPS

For a single-server deployment:

```bash
# On your VPS
git clone https://github.com/YOUR_USERNAME/matching-engine.git
cd matching-engine/docker

# Edit environment variables
export NEXT_PUBLIC_API_URL=http://your-server-ip:8000
export NEXT_PUBLIC_WS_URL=ws://your-server-ip:8000/ws

# Build and run
docker-compose up -d --build
```

Access:
- Frontend: `http://your-server-ip:3000`
- API: `http://your-server-ip:8000`
- API Docs: `http://your-server-ip:8000/docs`

## Environment Variables

### Frontend (Vercel)

| Variable | Description | Example |
|----------|-------------|---------|
| `NEXT_PUBLIC_API_URL` | Backend API URL | `https://api.example.com` |
| `NEXT_PUBLIC_WS_URL` | WebSocket URL | `wss://api.example.com/ws` |

### Backend (Railway)

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port | `8000` |
| `PYTHONUNBUFFERED` | Python output buffering | `1` |

## SSL/TLS

- **Vercel**: Automatic HTTPS
- **Railway**: Automatic HTTPS
- **Self-hosted**: Use Nginx/Caddy as reverse proxy with Let's Encrypt

## Monitoring

### Health Check Endpoint

```bash
curl https://your-api.railway.app/health
# {"status":"healthy","engine":true}
```

### Metrics Endpoint

```bash
curl https://your-api.railway.app/stats
# {"total_orders":1234,"total_trades":567,...}
```

## Cost Estimates

| Service | Tier | Cost |
|---------|------|------|
| Vercel | Hobby | Free |
| Railway | Starter | ~$5/month |
| **Total** | | **~$5/month** |

For higher traffic, consider Railway's Pro plan or dedicated hosting.
