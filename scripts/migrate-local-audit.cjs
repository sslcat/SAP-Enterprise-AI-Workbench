// Add metadata-only diagnostics to the existing local SQLite database.
// Cloud Foundry uses HANA HDI deployment instead of this local migration.
const path = require('node:path');
const Database = require('better-sqlite3');

const file = path.resolve(__dirname, '..', 'workbench.db');
const db = new Database(file, { fileMustExist: true });
try {
  const columns = new Set(db.pragma('table_info(workbench_RequestAudits)').map(row => row.name));
  if (!columns.size) throw new Error('Local audit table does not exist');
  const additions = [
    ['providerHttpStatus', 'INTEGER'],
    ['finishReason', 'NVARCHAR(40)'],
    ['moduleStages', 'NVARCHAR(250)'],
    ['outputShape', 'NVARCHAR(30)']
  ];
  db.transaction(() => {
    for (const [name, type] of additions) {
      if (!columns.has(name)) db.exec(`ALTER TABLE workbench_RequestAudits ADD COLUMN ${name} ${type}`);
    }
    // SQLite does not refresh CDS projection views when a table gains columns.
    // Recreate only this read-only local projection; audit rows stay in the table.
    const view = db.prepare("SELECT type FROM sqlite_master WHERE name = 'WorkbenchService_RequestAudits'").get();
    if (view?.type === 'view') {
      db.exec('DROP VIEW WorkbenchService_RequestAudits');
      db.exec('CREATE VIEW WorkbenchService_RequestAudits AS SELECT * FROM workbench_RequestAudits');
    }
  })();
  console.log(`Local audit migration complete; rows preserved: ${db.prepare('SELECT COUNT(*) AS n FROM workbench_RequestAudits').get().n}`);
} finally {
  db.close();
}
