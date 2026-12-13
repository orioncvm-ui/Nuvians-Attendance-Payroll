# PipelineHQ: office installation (Windows)

PipelineHQ runs on **one office computer (the "server PC")**. Everyone else opens it in a web browser over the office Wi-Fi or LAN. No internet is needed to use it.

## A. One-time setup on the server PC

1. **Install Node.js.** Download the **LTS** version (22 or newer) from https://nodejs.org and install it with the default options. This is the only thing to install.
2. **Copy the PipelineHQ folder** to the PC, for example `C:\PipelineHQ`. Don't put it on the Desktop or in a synced cloud folder.
3. **Create your settings file.** In the folder, copy `pipelinehq.env.example` to a new file named `pipelinehq.env` (so you have both). Open `pipelinehq.env` in Notepad and change:
   - `ADMIN_EMAIL` to your own email (it is your login name).
   - `ADMIN_PASSWORD` to a password of your choice (at least 10 characters, letters and numbers).
   - `COMPANY_NAME` if needed.
   Leave the rest as it is, then save.
4. **Start it.** Double-click `START-PIPELINEHQ.bat`. A black window opens and shows something like:
   ```
   On this computer:   http://localhost:3000
   Other computers:    http://192.168.1.25:3000
   ```
   Keep that window open (you can minimise it). Closing it stops PipelineHQ.
5. **Sign in** on the server PC at `http://localhost:3000` with your email and password. It will ask you to choose a new password. Do that.
6. **Remove the password from the settings file.** Open `pipelinehq.env`, delete the `ADMIN_PASSWORD` line and save.
7. In **Settings**, check the company name, GSTIN, registered state (Madhya Pradesh) and GST rate (5%).
8. In **Sales Team**, add your people (managers and sales executives). Each gets a temporary password shown once; give it to them and they will change it on first sign-in.

## B. Let other computers and phones in the office use it

1. **Windows Firewall.** The first time it starts, Windows may ask whether to allow Node.js on the network. Choose **Allow** for **Private networks**. If it didn't ask, open *Windows Security > Firewall > Advanced settings > Inbound rules > New rule > Port > TCP 3000 > Allow > Private*.
2. **Give the server PC a fixed address**, so the link never changes. Easiest way: in your Wi-Fi router's settings, find *DHCP reservation* (or *address reservation*) and reserve the current address (for example `192.168.1.25`) for this PC. Ask whoever set up your router if unsure.
3. On any other computer or phone **on the same Wi-Fi**, open `http://192.168.1.25:3000` (use the "Other computers" address from step A4). Bookmark it.
4. **Do not "port forward" this to the internet.** Office use over plain `http` is only safe inside your own network. The online move (below) adds HTTPS.

## C. Keep it running

- **Start automatically after a restart:** press `Win + R`, type `shell:startup`, press Enter, and put a **shortcut** to `START-PIPELINEHQ.bat` in that folder. (Right-click the file > Show more options > Create shortcut > drag it into the startup folder.) After the PC restarts and someone signs in to Windows, PipelineHQ starts.
- **Never let the server PC sleep.** *Settings > System > Power > Screen and sleep*: set "When plugged in, put my device to sleep after" to **Never**.
- **Stopping:** close the black window. Staff are signed out of nothing; they just can't reach it until you start it again.

## D. Backups (very important)

- PipelineHQ makes a backup **automatically every day** and keeps the last 14, in `data\backups`.
- You can also make or download one any time: **Settings > Backup & restore**.
- A backup kept only on the same PC is not safe if the PC fails. **Copy backups elsewhere weekly**: plug in a pen drive and run `BACKUP-TO-FOLDER.bat E:\PipelineHQ-backups` (use your drive letter), or copy the `data\backups` folder to Google Drive.
- **Restore:** Settings > Backup & restore > choose a backup file > Check & restore. This replaces all current data and signs everyone out.

## E. Updating to a newer version

1. Stop PipelineHQ and make a backup.
2. Copy the new files over the old folder, **but keep** your `data` folder and `pipelinehq.env`.
3. Start it again. Database changes are applied automatically on start.

## F. Moving it online later (for field staff)

Nothing needs rebuilding:
1. Make a backup on the office PC (Settings > Backup & restore > Back up now > Download).
2. Install PipelineHQ on a hosted server (a small cloud server), with a domain name and HTTPS in front of it, and use these settings: `HOST=127.0.0.1`, `COOKIE_SECURE=1`, `NODE_ENV=production`.
3. Restore the backup there (Settings > Backup & restore).
4. Staff switch to the new web address. **Retire the office copy** so two copies never take new data.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| "Node.js is not installed" | Install Node LTS from nodejs.org, then start again. |
| Other computers can't open the link | Check the firewall step (B1), that both are on the same Wi-Fi, and that the black window is still open. |
| Link stopped working after a router restart | The PC's address changed; do the fixed-address step (B2). |
| Forgot the admin password | Another admin can reset it in Sales Team. If you were the only admin, stop the app, rename the `data` folder, set `ADMIN_EMAIL`/`ADMIN_PASSWORD` again and restore your latest backup. |
| "Address already in use" | PipelineHQ is already running, or change `PORT` in `pipelinehq.env`. |
