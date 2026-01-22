# 🚀 Kingsman Cuts - Deployment Guide

Your application is **Deployment Ready!** ✅

I have verified the codebase and made necessary adjustments (like fixing API paths) to ensure smooth deployment.

## 📦 Prerequisites

To deploy this application, you will need a hosting provider that supports **Node.js** and **MongoDB**.

**Recommended Providers:**
- **Render** (Easiest, has free tier for Web Services)
- **Railway** (Good developer experience)
- **Heroku** (Classic, reliable)
- **DigitalOcean App Platform**

## 🔧 Environment Variables

You MUST set the following environment variables in your production environment:

| Variable | Description | Example Value |
|----------|-------------|---------------|
| `MONGODB_URI` | Connection string for your MongoDB database | `mongodb+srv://user:pass@cluster.mongodb.net/dbname` |
| `JWT_SECRET` | Secret key for signing login tokens | `super_secret_secure_key_123` |
| `PORT` | (Optional) Port to run on (usually set by host) | `3000` |
| `ADMIN_USERNAME` | (Optional) Initial admin username | `admin` |
| `ADMIN_PASSWORD` | (Optional) Initial admin password | `password123` |

## 🔒 Security: Setting Admin Password

### Option 1: Env Vars (New Deployments)
Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in your environment variables **before** deploying. The app will create this user if no admins exist.

### Option 2: Update Script (Existing Deployments)
If you have already deployed or want to change the password later, run this command in your terminal:

```bash
node update-admin.js <username> <new_password>
```

Example: `node update-admin.js admin MySuperSecretPass!`

## 🚀 How to Deploy (Example: Render)

1.  **Push your code** to GitHub.
2.  **Create a New Web Service** on Render.
3.  **Connect your repository**.
4.  **Settings**:
    *   **Runtime**: Node
    *   **Build Command**: `npm install`
    *   **Start Command**: `npm start`
5.  **Environment Variables**: Add the variables listed above.
6.  **Deploy!**

## 🛠️ verification Checklist (Completed)

- [x] **API Paths**: Updated `script.js` to use relative paths (`/api`) instead of localhost.
- [x] **Server Config**: `server.js` is configured to use `process.env.PORT` and `process.env.MONGODB_URI`.
- [x] **Frontend Assets**: Static files are correctly served by Express.
- [x] **Dependencies**: `package.json` includes all necessary packages.

## 📝 Important Notes

- **Database**: You need a cloud MongoDB database. **MongoDB Atlas** offers a free tier that works perfectly with this app.
- **Admin Access**: On first deployment, the default admin account will be created if it doesn't exist. Use the credentials you set in env vars or the defaults (`admin` / `password123`) to log in and change them immediately.

Good luck with your launch! 💈
