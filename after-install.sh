#!/bin/sh
cat > /usr/local/bin/tc <<'SCRIPT'
#!/bin/sh
exec env ELECTRON_RUN_AS_NODE=1 /opt/TC\ Desktop/tc-desktop /opt/TC\ Desktop/resources/cli.cjs "$@"
SCRIPT
chmod 755 /usr/local/bin/tc
