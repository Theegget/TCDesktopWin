const { shell, safeStorage, app } = require('electron');
const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

const CLIENT_ID = 'tc_U9lv_j0JFiyORCnFUPcBj9WOYLDFzh72';
const REDIRECT = 'http://127.0.0.1:47821/callback';
const ACCOUNTS = 'https://accounts.theegget.com';
const API = 'https://api.theegget.com';

let token = null;

const sessionPath = () =>
    path.join(app.getPath('userData'), 'tc-session');

function secureStorage() {
    return safeStorage.isEncryptionAvailable() &&
        !(process.platform === 'linux' &&
        safeStorage.getSelectedStorageBackend() === 'basic_text');
}

async function request(endpoint) {
    if (!token) throw Error('Not signed in');

    const res = await fetch(API + endpoint, {
        headers: { Authorization: 'Bearer ' + token }
    });

    if (!res.ok) throw Error('TC Accounts HTTP ' + res.status);

    return res.json();
}

const getAccount = () => request('/v1/me');
const getBadges = () => request('/v1/desktop/badges');
const getBadgeCatalog = () => request('/v1/desktop/badges/catalog');

async function restoreSession() {
    try {
        if (!secureStorage()) return null;
        token = safeStorage.decryptString(
            await fs.readFile(sessionPath())
        );
        const account = await getAccount();
        badgeEvent('desktop_open').catch(console.error);
        return account;
    } catch {
        token = null;
        return null;
    }
}

async function signIn() {
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256')
        .update(verifier).digest('base64url');
    const state = crypto.randomBytes(32).toString('base64url');

    return new Promise((resolve, reject) => {
        let timer;
        let handled = false;

        const server = http.createServer(async (req, res) => {
            const url = new URL(req.url, REDIRECT);

            if (url.pathname !== '/callback' ||
                url.searchParams.get('state') !== state) {
                res.writeHead(400);
                return res.end('Invalid callback');
            }

            if (handled) {
                res.writeHead(409);
                return res.end('Already processed');
            }

            handled = true;
            clearTimeout(timer);

            try {
                const code = url.searchParams.get('code');
                if (!code) throw Error('Authorization cancelled');

                const response = await fetch(
                    ACCOUNTS + '/oauth/token', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded'
                        },
                        body: new URLSearchParams({
                            grant_type: 'authorization_code',
                            client_id: CLIENT_ID,
                            redirect_uri: REDIRECT,
                            code,
                            code_verifier: verifier,
                            resource: API
                        }),
                        signal: AbortSignal.timeout(30000)
                    }
                );

                const data = await response.json();

                if (!response.ok || !data.access_token)
                    throw Error(data.error || 'Authorization failed');

                token = data.access_token;
                const account = await getAccount();

                if (secureStorage()) {
                    await fs.writeFile(
                        sessionPath(),
                        safeStorage.encryptString(token),
                        { mode: 0o600 }
                    );
                }

                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8'
                });

                res.end('<body style="background:#111;color:white;text-align:center;font-family:Arial;padding:80px"><h1>Theegget Creations Desktop</h1><h2>Successfully signed in</h2><p>You may close this tab.</p></body>');

                badgeEvent('desktop_open').catch(console.error);
                resolve(account);
            } catch (error) {
                token = null;
                res.writeHead(400);
                res.end('Sign-in failed. Return to Desktop.');
                reject(error);
            } finally {
                server.close();
            }
        });

        server.once('error', reject);

        server.listen(47821, '127.0.0.1', () => {
            const url = new URL(ACCOUNTS + '/oauth/authorize');

            url.search = new URLSearchParams({
                response_type: 'code',
                client_id: CLIENT_ID,
                redirect_uri: REDIRECT,
                scope: 'profile profile.read account.id.read profile.username.read profile.display_name.read profile.bio.read profile.avatar.read profile.banner.read account.email.read account.created_at.read account.status.read account.verified.read account.locale.read account.preferences.read email',
                code_challenge: challenge,
                code_challenge_method: 'S256',
                state,
                resource: API
            }).toString();

            timer = setTimeout(() => {
                server.close();
                reject(Error('Sign-in timed out'));
            }, 300000);

            shell.openExternal(url.toString()).catch(error => {
                clearTimeout(timer);
                server.close();
                reject(error);
            });
        });
    });
}

async function signOut() {
    token = null;
    await fs.rm(sessionPath(), { force: true });
}

module.exports = {
    signIn,
    signOut,
    restoreSession,
    getAccount,
    getBadges,
    getBadgeCatalog
};

async function badgeEvent(type, details = {}) {
    if (!token) return [];

    const response = await fetch(
        API + '/v1/desktop/badges/events',
        {
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + token,
                'Content-Type': 'application/json'
            },
            signal: AbortSignal.timeout(15000),
            body: JSON.stringify({
                type,
                platform: process.platform,
                event_id: crypto.randomUUID(),
                desktop_version: app.getVersion(),
                timezone: Intl.DateTimeFormat()
                    .resolvedOptions().timeZone,
                details
            })
        }
    );

    if (!response.ok) {
        throw Error('Badge API HTTP ' + response.status);
    }

    const result = await response.json();
    const { Notification } = require('electron');

    for (const badge of result.awarded || []) {
        if (Notification.isSupported() &&
            require('./settings.cjs').get().notifications) {
            new Notification({
                title: 'You earned the badge: ' + badge.name,
                body: badge.description
            }).show();
        }
    }

    return result.awarded || [];
}

module.exports.badgeEvent = badgeEvent;
