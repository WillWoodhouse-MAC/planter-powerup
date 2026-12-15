# Planter Design Sheet – Trello Power-Up: Setup Guide

Adds a **Planter Design** sheet to Trello cards. The planter manager fills it in on the card. Each time they click **Save & update PDF**, the sheet is saved on the card and a PDF in the template layout is attached, replacing the previous one, so the crew's timesheet app always shows the current design. The office bills from the **Totals** on the card.

It costs nothing to run. The files are hosted free on GitHub Pages, the data lives in Trello, and nothing runs on a server or uses Claude.

**You need:** a computer, a free GitHub account, and someone with **admin** rights on the Trello workspace *Midwest Arbor Maintenance Department*. Allow about 30 minutes.

In the steps below, replace `YOURNAME` with your GitHub username.

---

## Part 1 – Put the files online (GitHub Pages)

1. **Unzip** `planter-powerup.zip`. You'll get a `planter-powerup` folder containing `index.html`, `sheet.html`, `section.html`, `shared.js`, `config.js`, `style.css`, `icon.svg`, `README.md` and a `lib` folder.
2. Go to **github.com** and sign in, or create a free account.
3. Click **+** (top right) → **New repository**.
   - Repository name: `planter-powerup`
   - Choose **Public**. GitHub Pages is free for public repositories.
   - Click **Create repository**.
4. On the new repository page, click the link **uploading an existing file**.
5. Open the unzipped `planter-powerup` folder, select **everything inside it, including the `lib` folder**, and drag it onto the GitHub page. Drag the contents of the folder, not the folder itself.
6. Wait for the uploads to finish, then click **Commit changes**.
   - Check that the file list shows `index.html` at the top level and a `lib` folder containing two files.
7. Click **Settings** (top of the repository) → **Pages** (left side).
   - Under **Build and deployment → Source**, choose **Deploy from a branch**.
   - Under **Branch**, choose **main** and **/ (root)**, then click **Save**.
8. Wait 1–2 minutes and refresh. The page shows **"Your site is live at https://YOURNAME.github.io/planter-powerup/"**.
9. **Check it:** open `https://YOURNAME.github.io/planter-powerup/icon.svg` in your browser. You should see a small planter icon. If you get a 404 error, wait another minute and try again.

## Part 2 – Create the Power-Up in Trello

Do this as a Trello **workspace admin**.

1. Go to **https://trello.com/power-ups/admin** and click **New**.
2. Fill in:
   - **New Power-Up or integration name:** `Planter Design Sheet`
   - **Workspace:** Midwest Arbor Maintenance Department
   - **Iframe connector URL:** `https://YOURNAME.github.io/planter-powerup/index.html`
   - **Email, Support contact, Author:** your details
3. Click **Create**.
4. Open the **Capabilities** tab and turn on these three, leaving the rest off:
   - **Card back section**
   - **Card badges**
   - **Card buttons**

## Part 3 – API key (this lets it attach the PDF)

1. Still in the Power-Up admin page, open the **API key** tab and click **Generate a new API key**.
2. Find **Allowed origins** and add: `https://YOURNAME.github.io`
   (no `/planter-powerup` on the end and no trailing slash). Save.
3. **Copy the API key.** It's a long string of letters and numbers. You don't need the "secret".
4. Back on GitHub, open your `planter-powerup` repository → click **config.js** → click the **pencil icon** (Edit).
5. Find this line:
   `appKey: 'PASTE_YOUR_TRELLO_API_KEY_HERE',`
   and replace the text between the quote marks with your key, so it looks like:
   `appKey: 'abc123yourkey…',`
6. Click **Commit changes** (twice, if GitHub asks again). Wait about a minute for the site to update.

## Part 4 – Turn it on for your boards

On **each board that holds planter cards**, for example *9-1-2 – Seasonal Holding Board*, and any board those cards move to:

1. Open the board → **Power-Ups** (top right) → **Add Power-Ups**.
2. On the left, click **Custom**. **Planter Design Sheet** appears there.
3. Click **Add**.

If a card moves to a board without the Power-Up, nothing is lost. The sheet just stays hidden there, and the attached PDF still shows on the card.

## Part 5 – First test (do this on one card before rolling out)

1. Open a planter card, for example `Daul, Jim | 15796 | Winter Planters`.
2. You'll see a **Planter Design** section. Click **Create design sheet**.
3. Check the header. Customer, Job # and Season fill in from the card name. Add the address under **Job info** if it's missing.
4. On the **Design** tab, name a location, then set the planter count, sun/shade and notes. Add a few materials: start typing to see the season's suggestions, pick a unit (Pieces / Bundles / Bunches), and set the quantity.
5. Click **Save & update PDF**.
6. **First time only:** a yellow bar says *"One-time step: allow this Power-Up to attach the PDF."* Click **Allow**, then **Allow** again in the Trello window that opens. Each person who saves sheets does this once.
7. Close the sheet. The card should show:
   - the Planter Design summary, with material totals for billing;
   - a PDF attachment named like `Daul - 15796 - Winter Planter Design.pdf`.
8. **Check the crew side:** confirm the PDF shows up in the crew's timesheet app for that job.
9. Edit something, save again, and confirm the old PDF is replaced rather than duplicated.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| No "Planter Design" section on the card | The Power-Up isn't added to that board (Part 4), or **Card back section** isn't turned on (Part 2, step 4). |
| Section shows but stays blank | Check the Iframe connector URL is exactly `https://YOURNAME.github.io/planter-powerup/index.html` and that the `icon.svg` check in Part 1 works. |
| "Allow" fails or says invalid origin | Add `https://YOURNAME.github.io` to **Allowed origins** (Part 3, step 2) and confirm the key in `config.js` is correct. |
| Sheet saves but no PDF appears | Click **Allow** in the yellow bar. If it keeps asking, re-check the API key in `config.js`. |
| A change on GitHub isn't showing | GitHub Pages can take a few minutes to update. Close and reopen the card, or refresh Trello. |

## Changing things later (all in `config.js` on GitHub → pencil icon → Commit)

- **Material lists:** under `materials:` there's a list for each season. Add, remove or fix names. Keep each name in quotes, followed by a comma.
- **Units:** `units: ['Pieces', 'Bundles', 'Bunches']`
- **Sun/Shade choices:** `sunOptions: [...]`

## Files
| File | What it is |
|---|---|
| `index.html` | Connector Trello loads; adds the section, badge and button |
| `section.html` | Summary on the back of the card |
| `sheet.html` | The full-screen editor the manager uses |
| `shared.js` | Saving, totals, PDF layout and attaching |
| `config.js` | Your API key, units, Sun/Shade options and season material lists |
| `style.css`, `icon.svg` | Look and icon |
| `lib/` | Bundled PDF and compression libraries (jsPDF, lz-string) |
