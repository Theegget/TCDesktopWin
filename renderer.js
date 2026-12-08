
const el = id => document.getElementById(id);
let currentPage = 'dashboard';
let generation = 0;
// One automatic version check per running TCD session, on first Library visit.
let libraryUpdateCheck = null;
let availableUpdates = new Set();

function checkLibraryUpdatesOnce() {
    if (!libraryUpdateCheck) {
        libraryUpdateCheck = window.tcSettings.checkUpdates()
            .then(data => {
                availableUpdates = new Set(
                    (data.applications || [])
                        .filter(app => app.available === true)
                        .map(app => app.id)
                );
                return availableUpdates;
            })
            .catch(error => {
                console.warn('Application update check failed:', error);
                availableUpdates = new Set();
                return availableUpdates;
            });
    }
    return libraryUpdateCheck;
}
function resetLibraryUpdateCheck() {
    libraryUpdateCheck = null;
    availableUpdates = new Set();
}

function page(id, title) {
    currentPage = id;
    generation++;
    el('title').textContent = title;
    el('apps').replaceChildren();
    el('log').hidden = true;
    el('profile-menu').hidden = true;

    document.querySelectorAll('aside button').forEach(b => {
        b.classList.toggle('active', b.id === id);
    });

    return el('apps');
}

function dashboard() {
    const root = page('dashboard', 'Dashboard');

    root.innerHTML = `
        <p class="muted">Your hub for Theegget Creations.</p>

        <section class="section">
            <h2>Latest news</h2>
            <article>
                <h3>Welcome to TC Desktop</h3>
                <p>Discover official applications and stay connected
                with Theegget Creations.</p>
                <small>Development version</small>
            </article>
        </section>

        <section class="section">
            <div class="dashboard-grid">
                <article>
                    <h3>Upcoming events</h3>
                    <p class="muted">No events to display.</p>
                </article>
                <article>
                    <h3>Announcements</h3>
                    <p class="muted">No announcements to display.</p>
                </article>
            </div>
        </section>

        <section class="section">
            <h2>Apps</h2>
            <article class="store-card" id="store-shortcut"
                tabindex="0" role="button">
                <div class="store-icon">TC</div>
                <h3>TC Store</h3>
                <p class="muted">Discover official TC applications.</p>
                <button>Open Store</button>
            </article>
        </section>
    `;

    const shortcut = el('store-shortcut');
    shortcut.onclick = () => renderApps(false);
    shortcut.onkeydown = e => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            renderApps(false);
        }
    };
}

async function renderApps(installed) {
    const root = page(
        installed ? 'installed' : 'home',
        installed ? 'Library' : 'TC Store'
    );

    const request = generation;
    root.textContent = 'Loading applications...';

    try {
        const [apps] = await Promise.all([
            window.tc.catalog(),
            installed ? checkLibraryUpdatesOnce() : Promise.resolve()
        ]);

        if (request !== generation ||
            el('title').textContent !==
            (installed ? 'Library' : 'TC Store')) return;

        root.replaceChildren();

        for (const a of apps) {
            if (installed && !a.version) continue;

            const card = document.createElement('article');
            const title = document.createElement('h2');
            title.textContent = a.name;

            const status = document.createElement('p');
            status.textContent = a.version
                ? 'Installed: ' + a.version
                : 'Not installed';

            card.append(title, status);

            const commands = a.version
                ? ['launch', ...(availableUpdates.has(a.id) ? ['update'] : []), 'uninstall']
                : ['install'];

            for (const cmd of commands) {
                const b = document.createElement('button');
                b.textContent =
                    cmd[0].toUpperCase() + cmd.slice(1);

                b.onclick = async () => {
                    card.querySelectorAll('button')
                        .forEach(x => x.disabled = true);

                    el('log').hidden = false;
                    el('log').textContent = 'Working...';

                    try {
                        await window.tc.command([cmd, a.id]);
                        if (['install', 'update', 'uninstall'].includes(cmd)) {
                            resetLibraryUpdateCheck();
                        }

                        if (request === generation &&
                            el('title').textContent ===
                            (installed ? 'Library' : 'TC Store')) {
                            el('log').hidden = true;
                            renderApps(installed);
                        }
                    } catch (e) {
                        if (request === generation) {
                            el('log').hidden = false;
                            el('log').textContent = e.message;
                        }
                    } finally {
                        card.querySelectorAll('button')
                            .forEach(x => x.disabled = false);
                    }
                };

                card.append(b);
            }

            root.append(card);
        }

        if (!root.children.length) {
            root.textContent = 'Your library is empty.';
        }

    } catch (e) {
        if (request === generation) {
            root.textContent = e.message;
        }
    }
}

el('taskbar').onclick = () => {
    el('sidebar').hidden = !el('sidebar').hidden;
    el('taskbar').title = el('sidebar').hidden
        ? 'Open taskbar' : 'Close taskbar';
};

el('profile').onclick = () => {
    el('profile-menu').hidden = !el('profile-menu').hidden;
};

el('profile-menu').addEventListener('click', () => {
    el('profile-menu').hidden = true;
    generation++;
});

el('dashboard').onclick = dashboard;
el('home').onclick = () => renderApps(false);
el('installed').onclick = () => renderApps(true);

el('downloads').onclick = () => {
    page('downloads', 'Downloads').innerHTML =
        '<article><h3>Downloads</h3><p class="muted">Download management is not yet available.</p></article>';
};

el('settings').onclick = () => {
    page('settings', 'Settings').innerHTML =
        '<article><h3>About Desktop</h3><p>Theegget Creations Desktop</p><small>Version 0.1.0 Dev</small></article>';
};

el('minimize').onclick = () => window.tcWindow.minimize();
el('maximize').onclick = () => window.tcWindow.maximize();
el('close').onclick = () => window.tcWindow.close();

dashboard();

el('close').oncontextmenu = event => {
    event.preventDefault();
    window.tcWindow.closeMenu();
};

el('close').title = 'Close (right-click to force close)';
