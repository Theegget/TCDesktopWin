const { Notification } = require('electron');

const API = 'https://accounts.theegget.com/api/badges';

let accessToken = null;
let collection = [];

function setSession(token) {
    accessToken = token;
    collection = [];
}

function signOut() {
    accessToken = null;
    collection = [];
}

async function request(endpoint, options = {}) {
    if (!accessToken) {
        throw new Error('TC Account sign-in required.');
    }

    const response = await fetch(API + endpoint, {
        ...options,
        headers: {
            'Authorization': 'Bearer ' + accessToken,
            'Content-Type': 'application/json'
        }
    });

    if (!response.ok) {
        throw new Error('Badge API error: ' + response.status);
    }

    return response.json();
}

function notify(title, body) {
    if (Notification.isSupported()) {
        new Notification({ title, body }).show();
    }
}

async function sync() {
    const result = await request('/me');
    collection = result.badges || [];
    return collection;
}

async function event(type, details = {}) {
    const result = await request('/events', {
        method: 'POST',
        body: JSON.stringify({
            type,
            details,
            platform: process.platform,
            timestamp: new Date().toISOString()
        })
    });

    for (const badge of result.awarded || []) {
        notify(
            'Badge unlocked: ' + badge.name,
            badge.description
        );
    }

    for (const badge of result.revoked || []) {
        notify(
            'Badge revoked: ' + badge.name,
            badge.reason || 'Badge requirements no longer met.'
        );
    }

    for (const badge of result.restored || []) {
        notify(
            'Badge restored: ' + badge.name,
            badge.description
        );
    }

    await sync();
    return result;
}

function getCollection() {
    return [...collection];
}

module.exports = {
    setSession,
    signOut,
    sync,
    event,
    getCollection,
    notify
};
