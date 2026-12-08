
const crypto = require('node:crypto');

const operations = new Map();
const controllers = new Map();

function list() {
    return Array.from(operations.values())
        .sort((a,b) => b.started - a.started);
}

function create(action, appId) {
    if (list().some(o =>
        o.appId === appId &&
        ['waiting','downloading','installing','removing']
            .includes(o.status)
    )) {
        throw Error('An operation is already running for this application.');
    }

    const id = crypto.randomUUID();

    const operation = {
        id,
        action,
        appId,
        status: 'waiting',
        progress: 0,
        received: 0,
        total: 0,
        speed: 0,
        started: Date.now(),
        error: null
    };

    operations.set(id, operation);
    controllers.set(id, new AbortController());

    return operation;
}

function update(id, values) {
    const operation = operations.get(id);
    if (operation) Object.assign(operation, values);
}

function signal(id) {
    return controllers.get(id)?.signal;
}

function cancel(id) {
    const operation = operations.get(id);

    if (!operation ||
        !['waiting','downloading'].includes(operation.status)) {
        throw Error('This operation cannot be cancelled safely.');
    }

    controllers.get(id)?.abort();
    update(id, {status:'cancelled'});
    return true;
}

function finish(id, status, error = null) {
    update(id, {
        status,
        error,
        finished: Date.now(),
        speed: 0
    });

    controllers.delete(id);
}

function active() {
    return list().some(o =>
        ['waiting','downloading','installing','removing']
            .includes(o.status)
    );
}

function clear() {
    for (const [id,o] of operations) {
        if (['completed','failed','cancelled'].includes(o.status))
            operations.delete(id);
    }
}

module.exports = {
    list, create, update, signal,
    cancel, finish, active, clear
};
