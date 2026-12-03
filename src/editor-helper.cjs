'use strict';
const net = require('node:net');
const [mode, value] = process.argv.slice(2);
const socket = net.createConnection(Number(process.env.GO_EDITOR_PORT), '127.0.0.1');
socket.setTimeout(600000);
const fail = () => {
  process.exitCode = 1;
  socket.destroy();
};
socket.on('timeout', fail);
socket.on('error', fail);
socket.on('connect', () =>
  socket.write(
    JSON.stringify({ token: process.env.GO_EDITOR_TOKEN, mode, value, cwd: process.cwd() }) + '\n',
  ),
);
let bytes = 0,
  data = '';
socket.on('data', (chunk) => {
  bytes += chunk.length;
  if (bytes > 262144) return fail();
  data += chunk.toString('ascii');
});
socket.on('close', () => {
  try {
    const reply = JSON.parse(data);
    if (reply.ok !== true) throw Error();
    if (mode === 'ask') process.stdout.write(Buffer.from(reply.answer, 'base64'));
  } catch {
    process.exitCode = 1;
  }
});
