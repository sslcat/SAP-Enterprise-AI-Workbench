const mock = require('../providers/mock');
const sap = require('../providers/sap');
function getProvider() { return process.env.AI_PROVIDER === 'sap' ? sap : mock; }
module.exports = { getProvider };
