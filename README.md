# TC Desktop — Linux preview
Requires Linux Mint x64, Node.js 22+, npm, and PolicyKit (pkexec).

Run `npm install` then `npm start`. Build with `npm run dist:linux`.
Install the generated DEB with the Software Manager or apt. The installer registers `tc` in /usr/local/bin. `tc help` lists supported commands.

This is an unsigned prototype. TC Accounts and badges are placeholders. The Studio release repository and Debian package name must be verified against the actual published release; private repositories will return an error. No compatibility matrix for Desktop versions exists yet. GUI and CLI use the same dpkg installation state. Packaging and graphical execution have not been tested here. Review the generated installer paths on Linux before distribution.
