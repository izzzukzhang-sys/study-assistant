'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const {createDeskServer} = require('../desk-server.cjs');

async function listen(t, server) {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return 'http://127.0.0.1:' + server.address().port;
}
async function desk(t, settings = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(),'study-notebook-'));
  t.after(() => fs.rm(directory, {recursive:true,force:true}));
  const url = await listen(t, createDeskServer({notebookDirectory:directory, ...settings}));
  return {url, directory};
}
module.exports = {listen, desk};
