
const {app} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const defaults = {
    theme: 'dark',
    notifications: true,
    autoCheckUpdates: true
};

function location() {
    return path.join(app.getPath('userData'), 'settings.json');
}

function get() {
    try {
        return {
            ...defaults,
            ...JSON.parse(fs.readFileSync(location(),'utf8'))
        };
    } catch {
        return {...defaults};
    }
}

function set(key,value) {
    if (!Object.hasOwn(defaults,key))
        throw Error('Unknown setting');

    if (key === 'theme' &&
        !['dark','light','system'].includes(value))
        throw Error('Invalid theme');

    if (key !== 'theme' && typeof value !== 'boolean')
        throw Error('Invalid setting value');

    const settings = get();
    settings[key] = value;

    const file = location();
    const temp = file + '.tmp';

    fs.writeFileSync(temp, JSON.stringify(settings,null,2), {
        mode: 0o600
    });

    fs.renameSync(temp,file);
    return settings;
}

module.exports = {get,set};
