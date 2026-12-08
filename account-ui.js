(() => {
    const api = window.tcAccount;
    const get = id => document.getElementById(id);

    let account = null;

    function updateProfileButton() {
        const profile = get('profile');
        if (!profile) return;

        profile.replaceChildren();
        profile.title = account
            ? account.display_name || account.username
            : 'Sign in';

        const fallback = () => {
            profile.innerHTML =
                '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="9" r="3"/><path d="M5 19c0-7 14-7 14 0"/></svg>';
        };

        fallback();

        const image = account?.avatar_url ||
                      account?.profile_picture;

        if (!image) return;

        try {
            const url = new URL(
                image,
                'https://accounts.theegget.com'
            );

            if (url.protocol !== 'https:') return;

            const img = document.createElement('img');
            img.src = url.href;
            img.alt = 'Profile picture';
            img.onerror = fallback;
            profile.replaceChildren(img);
        } catch {}
    }

    let generation = 0;

    function element(tag, text) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        return node;
    }

    function button(text, action) {
        const b = element('button', text);
        b.onclick = action;
        return b;
    }

    function page(name) {
        generation++;
        get('title').textContent = name;
        get('apps').replaceChildren();
        get('log').hidden = true;
        return get('apps');
    }

    function field(parent, label, value) {
        if (value == null || value === '') return;

        const row = element('div');
        row.style.cssText =
            'display:flex;justify-content:space-between;' +
            'gap:20px;padding:14px 0;border-bottom:1px solid #333';

        row.append(
            element('span', label),
            element('strong', String(value))
        );

        parent.append(row);
    }

    function renderAccount() {
        const root = page('Account');
        const card = element('article');

        root.append(card);

        if (!account) {
            card.append(element('h2', 'TC Account'));
            card.append(element('p', 'Sign in to your TC Account.'));

            const signIn = button('Sign in with TC', async () => {
                signIn.disabled = true;
                try {
                    account = await api.signIn();
                    updateProfileButton();
                    renderAccount();
                } catch (e) {
                    card.append(element('p', e.message));
                } finally {
                    signIn.disabled = false;
                }
            });

            card.append(signIn);
            return;
        }

        const profile = element('div');
        profile.style.cssText =
            'display:flex;align-items:center;gap:20px';

        const avatar = element('img');
        avatar.style.cssText =
            'width:84px;height:84px;border-radius:50%;object-fit:cover';

        const image = account.avatar_url || account.profile_picture;

        if (image) {
            try {
                const url = new URL(
                    image,
                    'https://accounts.theegget.com'
                );

                if (url.protocol === 'https:') {
                    avatar.src = url.href;
                    avatar.onerror = () => avatar.remove();
                    profile.append(avatar);
                }
            } catch {}
        }

        const identity = element('div');

        identity.append(
            element('h2',
        (account.display_name || account.username) +
        (Number(account.verified) ? ' ✓' : '')
    ),
            element('p', '@' + account.username)
        );

        profile.append(identity);
        card.append(profile);

        const roles = {
            1: 'User',
            2: 'Support',
            3: 'Admin',
            4: 'Co-owner',
            5: 'Owner'
        };

        if (Number(account.role) > 1) {
            field(card, 'Role', roles[account.role]);
        }
        
        
        field(card, 'Email', account.email);
        field(card, 'Status', account.status
        ? account.status[0].toUpperCase() +
          account.status.slice(1) : null);
        field(card, 'Created', account.created_at
        ? new Date(account.created_at).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        }) : null);
        field(card, 'Language', account.locale
        ? new Intl.DisplayNames(['en'], {
            type: 'language'
        }).of(account.locale) : null);
        field(card, 'Bio', account.bio);



        const actions = element('div');
        actions.style.marginTop = '20px';

        actions.append(
            button('Sign out', async () => {
                await api.signOut();
                account = null;
                updateProfileButton();
                renderAccount();
            })
        );

        card.append(actions);
    }

    async function renderBadges() {
        const root = page('Badges');
        const current = generation;

        if (!account) {
            root.append(element('p', 'Sign in to view your badges.'));
            root.append(button('Go to Account', renderAccount));
            return;
        }

        root.textContent = 'Loading badges...';

        try {
            const result = await api.badges();

            if (current !== generation ||
                get('title').textContent !== 'Badges') return;

            const badges = result.badges.filter(
                b => b.status === 'earned'
            );

            root.replaceChildren();

            root.append(element('p',
                badges.length + ' badges earned'
            ));

            for (const badge of badges) {
                const card = element('article');

                card.append(
                    element('h2', badge.name),
                    element('p', badge.description),
                    element('small', 'Unlocked')
                );

                root.append(card);
            }

            if (!badges.length) {
                root.append(element('p', 'No badges earned yet.'));
            }
        } catch (e) {
            if (current === generation &&
                get('title').textContent === 'Badges') {
                root.textContent = e.message;
            }
        }
    }

    get('account').onclick = renderAccount;
    get('badges').onclick = renderBadges;

    updateProfileButton();
    api.restore().then(result => {
        account = result;
        updateProfileButton();

        if (get('title').textContent === 'Account') {
            renderAccount();
        } else if (get('title').textContent === 'Badges') {
            renderBadges();
        }
    }).catch(() => {
        account = null;
    });
})();
