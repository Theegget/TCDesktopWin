const core = require('./core.cjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

async function main() {
    const args = process.argv.slice(2);

    if (args[0] === 'badges') {
        const config = process.env.APPDATA ||
            path.join(os.homedir(), 'AppData', 'Roaming');

        const pkg = require('./package.json');

        const file = path.join(
            config,
            pkg.productName || pkg.name,
            'badges.json'
        );

        if (!fs.existsSync(file)) {
            console.log('No badges earned yet.');
            return;
        }

        const data = JSON.parse(
            fs.readFileSync(file, 'utf8')
        );

        const earned = Object.values(data.earned || {});

        console.log('TC Desktop Badges');
        console.log(`Earned: ${earned.length}\n`);

        for (const badge of earned) {
            console.log(badge.name);
            console.log('  ' + badge.description);
            console.log('  Earned: ' + badge.earnedAt);
        }

        return;
    }

    if (args[0] === 'update' && args[1] === '--all') {
        for (const item of core.catalog) {
            if (await core.status(item)) {
                console.log('Updating ' + item.name);
                console.log(
                    await core.command(['update', item.id])
                );
            }
        }
        return;
    }

    const result = await core.command(args);

    if (args[0] === 'help') {
        console.log(result.replace(/\btc\b/g, 'tcd'));
        console.log('tcd badges — View earned badges');
        console.log('tcd update --all — Update all installed apps');
    } else {
        console.log(result);
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
