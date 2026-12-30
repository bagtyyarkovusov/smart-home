# Haven · Smart Home

A bilingual, single-household course demo. Place furniture and wall devices in Pascal, control the simulator through FastAPI and inspect the outcomes in an interactive two-storey home.

## Willow House walkthrough

Run `SMART_HOME_DEMO=1 ./start.sh` with `SMART_HOME_PASSWORD` unset for an isolated classroom demo. Visit [the dashboard](http://127.0.0.1:3160/dashboard). Select the **Admin** or **Resident** example to fill the form and press **Sign in**. These are public demo credentials. Keep the demo local and use synthetic data. It defaults to `backend/data/estate-demo.sqlite3`. Use a separate database for household mode.

1. Sign in as a resident. Drag to orbit the house. Select **Ground**, **Upper**, **Exploded**, or **2D**. Select a room below the model. **Labels** shows devices in that room. The map layers display sensor reports or estimated load only where data exists.
2. Choose **Living room** and preview **Movie**. Run it to turn on the TV, dim the lamp and move the curtains. In **Room scenes**, star a preset, duplicate it to create a personal version, or schedule a daily run. Restore the previous settings from the most recent run before changing the devices again. Scheduled runs use local wall time and require the backend to be running. The accelerated energy clock does not speed up schedules.
3. Open the garage fully, disconnect the charger and depart. Enable **Run Home scene on arrival** before returning. Connect the EV and check the power flow. Solar-only charging depends on surplus generation.
4. As admin, change weather, solar season, time, speed, reserve and tariff under **Energy**. The overview follows this clock until you preview another lighting time. Switch back with **Energy clock**. Simulate obstructions in **Garage** and offline sensors under **Climate control**.
5. **Household** lets the administrator add residents, disable access or reset passwords. Both changes revoke existing sessions. Admins also see activity, shared preset editing and floor-plan editing. The villa starts as a sample on an empty dashboard. Editing saves both floors together. The site, facade and steps are display elements tied to the villa template. Existing one-floor plans remain single-storey.

The power model samples confirmed device states using estimated wattages, a 6 kWp default array, a 13.5 kWh battery with 90% round-trip efficiency and a 60 kWh EV. It integrates power over simulated time in steps of at most five minutes. The battery defaults to a 20% reserve and a 95% ceiling. Grid costs use imports only. Savings compare against buying the entire load at the configured rate. These are teaching estimates. After idle periods the model uses the previous load for up to 30 simulated days.

## Household startup and Week 15 materials

Use Node 24, npm and uv. From the repository root run `./start.sh` and set the password for username `admin` at the prompt. Demo logins are disabled in this mode. Open [Haven](http://127.0.0.1:3160/dashboard) for the furnished walkthrough. On a fresh database, opening the [editor](http://127.0.0.1:3160/) directly gives a blank plan. Only the first **Edit floor plan** from the sample creates the furnished layout. The sample will never replace an existing save.

- **Offline rehearsal** — After one successful build, use `HAVEN_REUSE_BUILD=1 ./start.sh`. For a separate database set SMART_HOME_DB_PATH to a new file. Restart with the same path to verify persistence.
- **Simulator** — SMART_HOME_SIMULATOR_MODE accepts success, timeout or reject. Use separate synthetic data for fault injection. Use exactly one backend worker.
- **Containers** — Set SMART_HOME_PASSWORD in the shell and run `docker compose up --build`. Only loopback ports 3160 and 8160 are published. Keep the named volume. If a local network overlaps 10.214.15.0/28, set HAVEN_SUBNET to an unused private subnet. Stop with `docker compose down`.
- **Access** — The launcher and Compose require a password. Running Uvicorn directly with no SMART_HOME_PASSWORD enables the unauthenticated development fixture used by old tests. Never expose that mode to a network.
- **Guests** — Under **Household**, issue a time-limited sign-in for selected rooms or devices. Share the generated credentials displayed after creation. Guest history covers their own commands. Guests see their granted rooms and devices without access to the saved plan. Revoking a grant disconnects active guest sessions and prevents remaining steps of a guest scene from starting.
- **Comfort** — In **Climate control**, save a room preference. Once two household members have contributed, all participants can consent to the proposed median targets. Changes to preferences or participant access require fresh consent. Automatic climate control uses agreed targets wherever supported by the simulated equipment.
- **Materials** — [中文预验收材料与演示步骤](docs/week15/README.md) · [course checklist](docs/checkpoint-checklist-en.md) · [API and policy details](docs/week15/04-detailed-design.md) · [checks](docs/week15/05-tests.md).

The log assistant uses a local rule provider. It can explain recent events but has no write path. The environment and device responses are synthetic. The editor supports additional furniture through JSON. Fixed automation room assignments and fixed sample rooms are documented in the design.

## Earlier checkpoints

- [Week 13 demo spec](https://github.com/bagtyyarkovusov/smart-home/issues/2) and [first editor ticket](https://github.com/bagtyyarkovusov/smart-home/issues/3).
- [Team delivery workflow](docs/agents/coding-workflow.md) and [issue tracker](docs/agents/issue-tracker.md).

- [Team execution plan (中文)](docs/project-plan-zh.md) covers the four roles, GitHub workflow, and weekly deliverables.
- [Week 10 architecture](docs/architecture.md) covers the five layers, interfaces, and first end-to-end feature.
- [Course checklist](docs/checkpoint-checklist-en.md) covers the review, mandatory features, later demonstration, and final delivery.

For the Week 10 checkpoint, explain the household problem, show the five layers and walk through one lamp command and its result. The code dependency direction is **Presentation → Strategy → Control → Device**. Data is available through interfaces. Present the four team roles and the Week 13 demo goal.

## Run the Week 13 demo

Use the [Pascal workspace and FastAPI startup guide](frontend/pascal/README.md)
for the supported one-room demo.

## Run the Home3D fallback

Use Node.js 22.12+, npm and Git. From the repository root:

```sh
./frontend/setup-home3d.sh
cd frontend/.home3d
npm ci
npm run dev -- --host 127.0.0.1
```

Open [the editor](http://127.0.0.1:5173). Use **Wall** to pick two endpoints,
then open **Furniture** and drag **Sample Floor Lamp** onto the plan. Drag it again
to move it, adjust **Rotation** in the properties panel, then use **Save layout**.
Reload the page and switch between **2D Plan** and **3D View**.

The editor saves and reloads through `PUT` and `GET /api/layouts/week-13`. An
empty mock returns HTTP 404 and opens a blank plan. Saving writes
`frontend/.home3d/.mock/layout.json`. The [Week 13 layout contract](docs/contracts/week-13/README.md)
stores one wall and one sample floor lamp. Plan coordinates are in centimetres,
with x/y mapped to 3D X/Z in metres. Rotation is stored in degrees. The placed
lamp keeps its object ID and separate `deviceId: "lamp-7"` link.

To reproduce a save error, open [the failure demo](http://127.0.0.1:5173/?failSave=1),
make a layout edit and select **Save layout**. The first valid save in that page
session returns HTTP 500 with `layout_save_failed`. The draft stays visible.
Select **Retry save**, then reload to verify the edit was saved.

### Verify

From the repository root:

```sh
node --test frontend/tests/layout-http.test.mjs
cd frontend/.home3d
npm run build
SMART_HOME_BROWSER_CHANNEL=chrome npm run test:e2e -- --config tests/playwright.config.ts
```

The Playwright test starts with isolated storage, loads the committed fixture,
and checks the reopened Three.js wall and lamp transforms. It prints the HTTP statuses. Set `SMART_HOME_EVIDENCE_DIR` to an absolute output directory to
capture the failed save, the saved plan and both reopened views. Omit
`SMART_HOME_BROWSER_CHANNEL` if Playwright Chromium is already installed.

### Home3D attribution

Smart Home adapts [Home3D by lohith9](https://github.com/lohith9/Home_View) using
Route B at revision [`392bb92cbb5cf13a673795193aadb5e9c62b5bfe`](https://github.com/lohith9/Home_View/commit/392bb92cbb5cf13a673795193aadb5e9c62b5bfe).
Setup fetches that revision and applies the local integration patch in an ignored
directory. To assemble from a previously downloaded GitHub archive of the same
revision, pass its absolute ZIP path to `./frontend/setup-home3d.sh`.

## Nightfall demonstration

From this checkout, run `./start-nightfall.sh` and open
[Haven Nightfall](http://127.0.0.1:3178/dashboard). The browser origin, API port,
cookie and demo database are dedicated to this launcher. Choose **Admin** or
**Resident** on the demo sign-in screen. Use the normal `./start.sh` for a
password-protected household.

- **Overview** starts with the dusk view. Drag to orbit, scroll to zoom, or
  choose a storey. Open the sun control to switch to the energy clock.
- **Garage** shows the current position and vehicle trip. Open the door fully
  before moving the car. **Balcony Evening** adjusts the balcony light and shade.
- **Music** plays six original Sound-generated clips through this browser.
  Imported audio stays in the current tab. **Security** is a browser-only drill
  with an optional quiet siren. An alert pauses music in that tab.
- **Outdoors** offers independent controls for the pedestrian gate, pool, patio
  and garden. Outdoor and security simulations reset on reload.
- **Household** lets an administrator issue and revoke restricted guest access.
  Residents can propose and approve shared comfort targets in **Climate control**.
- **Energy** shows projected generation, charging and battery levels. Each room
  receives a share of grid cost according to its recorded load. The sample day
  synchronizes weather, occupancy, scenes and power without modifying live
  device settings, account expiry or household energy history.

Keep the date/time in the account layer independent of the accelerated energy
clock. Demo sound begins only after user action. Any local controls shown here
operate on simulated equipment.
