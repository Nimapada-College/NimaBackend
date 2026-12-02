/**
 * Import UG 2025 semester 3 papers from data/ug2025Sem3.json into `3rd-sem-2025`.
 * Rows are linked to `2025batch-UG` by autonomousRollNo. Inserts only; existing records are never changed.
 *
 *   node scripts/importUG2025Sem3.js --dry-run
 *   node scripts/importUG2025Sem3.js
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', 'config.env') });
const mongoose = require('mongoose');
const UG2025Batch = require('../models/UG2025Batch');
const { UG2025ThirdSem } = require('../models/UG2025Semesters');

const DRY_RUN = process.argv.includes('--dry-run');
const URI =
  process.env.REPAIR_MONGO_URI ||
  (process.env.MONGO_URI || '').replace('/admin-dashboard', '/nimapara-repair');
const key = (v) => String(v || '').trim().toUpperCase();

async function run() {
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'ug2025Sem3.json'), 'utf8'));
  await mongoose.connect(URI, { autoIndex: false });
  try {
    if (mongoose.connection.name !== 'nimapara-repair') {
      throw new Error(`Refusing to write to database "${mongoose.connection.name}"`);
    }
    const masters = new Map((await UG2025Batch.find({}).lean()).map((m) => [key(m.autonomousRollNo), m]));
    const existing = new Set((await UG2025ThirdSem.find({}).lean()).map((d) => key(d.autonomousRollNo)));
    const seen = new Set();
    const docs = [];
    const problems = [];

    for (const row of rows) {
      const roll = key(row.autonomousRollNo);
      const master = masters.get(roll);
      if (!master) problems.push(`${roll}: not in 2025batch-UG`);
      else if (seen.has(roll)) problems.push(`${roll}: repeated in file`);
      else if (!row.courses.length) problems.push(`${roll}: no papers`);
      else if (!existing.has(roll)) {
        const doc = new UG2025ThirdSem({
          student: master._id,
          batch: master.batch,
          programme: master.programme,
          autonomousRollNo: master.autonomousRollNo,
          collegeRollNo: master.collegeRollNo,
          name: master.name,
          dob: master.dob,
          abcId: master.abcId,
          department: master.department,
          stream: master.stream,
          registrationNumber: master.registrationNumber,
          semester: 3,
          courses: row.courses,
        });
        await doc.validate();
        docs.push(doc);
      }
      seen.add(roll);
    }

    console.log(`Rows: ${rows.length}, to insert: ${docs.length}, already present: ${existing.size}, problems: ${problems.length}`);
    problems.forEach((p) => console.log('  -', p));
    if (problems.length) throw new Error('Fix the problems first; nothing written');
    if (DRY_RUN) return console.log('Dry run: nothing written.');

    await UG2025ThirdSem.createIndexes();
    if (docs.length) await UG2025ThirdSem.insertMany(docs);
    console.log(`Done. total in 3rd-sem-2025: ${await UG2025ThirdSem.countDocuments()}`);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
