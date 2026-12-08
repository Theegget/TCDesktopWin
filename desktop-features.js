
(() => {
    const get = id => document.getElementById(id);
    let refreshTimer;
    let downloadBusy = false;

    function element(tag,text) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function button(text,action) {
        const b = element('button',text);
        b.onclick = action;
        return b;
    }

    function open(title) {
        get('title').textContent = title;
        get('apps').replaceChildren();
        get('profile-menu').hidden = true;
        get('log').hidden = true;
        return get('apps');
    }

    function formatBytes(bytes) {
        if (!bytes) return '0 B';
        const units = ['B','KB','MB','GB'];
        const index = Math.min(
            3,Math.floor(Math.log(bytes)/Math.log(1024))
        );
        return (bytes/1024**index).toFixed(1) +
            ' ' + units[index];
    }

    async function refreshDownloads() {
        if (get('title').textContent !== 'Downloads') {
            clearInterval(refreshTimer);
            return;
        }

        if (downloadBusy) return;
        downloadBusy = true;

        try {
            const operations = await window.tcOperations.list();

            if (get('title').textContent !== 'Downloads')
                return;

            const root = get('apps');
            root.replaceChildren();

            root.append(button('Clear completed',async()=>{
                await window.tcOperations.clear();
                refreshDownloads();
            }));

            if (!operations.length) {
                root.append(element('p','No downloads or operations.'));
                return;
            }

            for (const op of operations) {
                const card = element('article');

                card.append(
                    element('h2',
                        op.appId === 'studio'
                        ? 'TC Studio' : op.appId
                    ),
                    element('p',
                        op.status[0].toUpperCase() +
                        op.status.slice(1)
                    )
                );

                if (['downloading','installing'].includes(op.status)) {
                    const progress = element('progress');
                    progress.max = 100;
                    progress.value = op.progress;
                    progress.style.width = '100%';

                    card.append(
                        progress,
                        element('p',op.progress + '%'),
                        element('small',
                            formatBytes(op.received) + ' / ' +
                            formatBytes(op.total) + ' · ' +
                            formatBytes(op.speed) + '/s'
                        )
                    );
                }

                if (['waiting','downloading'].includes(op.status)) {
                    card.append(button('Cancel',async()=>{
                        try {
                            await window.tcOperations.cancel(op.id);
                        } catch (e) {
                            alert(e.message);
                        }
                    }));
                }

                if (op.error)
                    card.append(element('p',op.error));

                root.append(card);
            }
        } finally {
            downloadBusy = false;
        }
    }

    get('downloads').onclick = () => {
        open('Downloads');
        clearInterval(refreshTimer);
        refreshDownloads();
        refreshTimer = setInterval(refreshDownloads,750);
    };

    function applyTheme(theme) {
        const light = theme === 'light' ||
            (theme === 'system' &&
             matchMedia('(prefers-color-scheme: light)').matches);

        document.body.classList.toggle('light',light);
    }

    async function renderSettings() {
        const root = open('Settings');
        const settings = await window.tcSettings.get();

        if (get('title').textContent !== 'Settings') return;

        const appearance = element('article');
        appearance.append(element('h2','Appearance'));

        const select = element('select');

        for (const theme of ['dark','light','system']) {
            const option = element('option',
                theme[0].toUpperCase()+theme.slice(1));
            option.value = theme;
            select.append(option);
        }

        select.value = settings.theme;

        select.onchange = async () => {
            await window.tcSettings.set('theme',select.value);
            applyTheme(select.value);
        };

        appearance.append(select);
        root.append(appearance);

        const preferences = element('article');
        preferences.append(element('h2','Preferences'));

        for (const [key,label] of [
            ['notifications','Badge notifications'],
            ['autoCheckUpdates','Automatically check application updates']
        ]) {
            const row = element('label');
            row.style.display = 'block';
            row.style.padding = '12px 0';

            const check = element('input');
            check.type = 'checkbox';
            check.checked = settings[key];

            check.onchange = () =>
                window.tcSettings.set(key,check.checked);

            row.append(check,document.createTextNode(' '+label));
            preferences.append(row);
        }

        root.append(preferences);

        const updates = element('article');
        updates.append(element('h2','Updates'));

        const result = element('div');

        const check = button('Check for updates',async()=>{
            check.disabled = true;
            result.textContent = 'Checking...';

            try {
                const data = await window.tcSettings.checkUpdates();
                result.replaceChildren();

                result.append(element('p',
                    'Desktop version: '+data.desktopVersion
                ));

                if (!data.applications.length)
                    result.append(element('p','No installed applications.'));

                for (const app of data.applications) {
                    result.append(element('p',
                        app.name + ': ' +
                        (app.error || (app.available
                            ? 'Update available — '+app.latest
                            : 'Up to date'))
                    ));
                }
            } catch(e) {
                result.textContent = e.message;
            } finally {
                check.disabled = false;
            }
        });

        updates.append(check,result);
        root.append(updates);
    }

    get('settings').onclick = renderSettings;

    window.tcSettings.get()
        .then(s=>applyTheme(s.theme))
        .catch(console.error);
})();
