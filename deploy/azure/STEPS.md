# Put the backend and ML models on Azure

The website stays on Vercel. One Azure server runs the backend, all the ML models and the database.
Cost at December 2026 prices in Central India: about $34 a month plus tax (server $25, 64 GB disk $5, address $4).

Below, replace `NAME` with the DNS name you choose in step 1, and `KEY.pem` with the key file you download.

## 1. Create the server (Azure portal)

**Virtual machines → Create**, then:

| Setting | Value |
| --- | --- |
| Region | Central India |
| Image | Ubuntu Server 24.04 LTS, x64 |
| Size | `Standard_B2als_v2` (2 processors, 4 GB) |
| Sign-in | SSH public key, user name `azureuser`, generate a new key pair |
| Open ports | 22, 80 and 443 |
| Disk | Standard SSD, 64 GB |

Download the key file when asked and keep it safe: it opens the server.

After it is created, open the server's page:
1. Click **DNS name**, set a name label and save. The address becomes `NAME.centralindia.cloudapp.azure.com`. Make sure the IP is **Static**.
2. Under **Networking**, change the port 22 rule's source to **My IP address**, so others cannot try to sign in.

In **Cost Management → Budgets**, add an alert. It warns you but does not stop the spending.

## 2. Get the code onto the server

From PowerShell on your PC:

```powershell
ssh -i KEY.pem azureuser@NAME.centralindia.cloudapp.azure.com
```

Then on the server (use `main` instead of the branch once it is merged):

```bash
git clone --depth 1 -b deploy/azure-backend https://github.com/cantcodeAV/shelfzero.git
```

## 3. Copy the two private files

From PowerShell on your PC, in the `shelfzero` folder. These files are never in Git.

```powershell
scp -i KEY.pem backend/.env azureuser@NAME.centralindia.cloudapp.azure.com:shelfzero/backend/.env
```

```powershell
scp -i KEY.pem ml_research/artifacts/speech/asr-r7-v2/model.safetensors azureuser@NAME.centralindia.cloudapp.azure.com:shelfzero/ml_research/artifacts/speech/asr-r7-v2/
```

With `SHELFZERO_DEMO_MODE=1` in that file, anyone with the link can open the demo accounts.

## 4. Start it

On the server. The first time can take 10 minutes or more:

```bash
bash shelfzero/deploy/azure/setup.sh NAME.centralindia.cloudapp.azure.com
```

It checks the voice model, installs what is needed, starts everything and ends with `Ready: https://...`.
Open that link: it should say `"status":"ok"`. Then open `/api/ml/status` to see the models.

## 5. Connect the website

In Vercel, **Settings → Environment Variables**: set `VITE_API_BASE_URL` to `https://NAME.centralindia.cloudapp.azure.com` (no `/` at the end), then **redeploy**.

Once it works, add `SHELFZERO_CORS_ORIGINS=https://your-site.vercel.app` to `backend/.env` on the server and run step 4 again, so browsers refuse other websites.

## Looking after it

- **Update:** on the server, `cd shelfzero && git pull && bash deploy/azure/setup.sh`.
- **See messages:** `cd shelfzero/deploy/azure && sudo docker compose logs --tail 100 api`.
- **Backups:** made daily at 2 am India time, one kept for each weekday, in `/var/lib/shelfzero/backups` on the server. They are on the same disk, so copy them to your PC now and then.
- **Save credit:** press **Stop** in the portal. The disk and address still cost a little. Your data stays.
- The server restarts the app by itself after a crash or reboot.
