const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const babel = require('../../openimis-fe_js/node_modules/@babel/core');

function exportSheet(project) {
  const texts = [], tables = [];
  const tablePages = [];
  const rotated = [];
  const textSizes = [];
  let fontSize;
  let pages = 1;
  class PDF {
    addImage() {} setFont() {} setPage() {} save() {}
    setFontSize(size) { fontSize = size; }
    addPage() { pages += 1; }
    getNumberOfPages() { return pages; }
    text(value, x, y, options) {
      const content = Array.isArray(value) ? value.join(' ') : value;
      texts.push(content);
      textSizes.push([content, fontSize]);
      if (options?.angle) rotated.push([value, options.angle]);
    }
    splitTextToSize(value) { return [value]; }
    getTextWidth(value) { return String(value).length; }
  }
  const dependencies = {
    jspdf: { jsPDF: PDF },
    'jspdf-autotable': (doc, options) => {
      tables.push(options);
      tablePages.push(pages);
      options.head[1]?.forEach((raw) => {
        const data = { section: 'head', row: { index: 1 }, column: { index: 0 },
          cell: { raw, styles: {}, text: [raw], x: 0, y: 0, width: 8 } };
        options.didParseCell?.(data);
        data.cell.height = data.cell.styles.minCellHeight;
        options.didDrawCell?.(data);
      });
      options.didDrawPage();
    },
    '../assets/malawi-coat-of-arms.png': 'image',
    './beneficiary-identifiers': { firstValue: () => '', beneficiaryIdentifiers: () => ({}) },
    './searcher-utils': { locationFormatter: () => ['Balaka', 'Balaka North'] },
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/util/log-sheet-export.js'), 'utf8');
  const { code } = babel.transformSync(source, { babelrc: false, configFile: false,
    plugins: [require.resolve('../../openimis-fe_js/node_modules/@babel/plugin-transform-modules-commonjs')] });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, (name) => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
    return dependencies[name];
  });
  module.exports.downloadLogSheetPdf({ project, beneficiaries: [], translate: (key) => key });
  return { texts, tables, pages, tablePages, rotated, textSizes };
}

test('Training logsheet shows Training details and ordered snapshot topic codes', () => {
  const result = exportSheet({ projectType: 'TRAINING', name: 'Training A', workingDays: 1,
    benefitPlan: { name: 'RMEP' }, microCatchment: { name: 'Balaka North' },
    status: 'PREPARATION', sessionStartDate: '2026-11-19',
    sessionEndDate: '2026-11-30', trainingTopics: [
      { sequence: 2, code: 'BM01', name: 'Business Records', module: { name: 'Business Management' } },
      { sequence: 1, code: 'E01', name: 'Business Ideas', module: { name: 'Entrepreneurship' } },
    ] });
  assert.ok(result.texts.some((text) => text.includes('trainingTitle')));
  assert.ok(result.texts.some((text) => text.includes('Training A')));
  assert.ok(result.texts.every((text) => !text.includes('PREPARATION')));
  assert.ok(result.texts.some((text) => text.includes('RMEP')));
  assert.equal(result.texts.filter((text) => text.endsWith('trainingMicroCatchmentName: Balaka North')).length, 2);
  assert.ok(result.texts.some((text) => text.includes('2026-11-19 - 2026-11-30')));
  assert.ok(result.texts.some((text) => text.includes('Entrepreneurship, Business Management')));
  assert.deepEqual(result.tables[1].head[1], ['E01', 'BM01']);
  const attendanceColumns = Object.values(result.tables[1].columnStyles).slice(-2);
  assert.equal(attendanceColumns[0].cellWidth, attendanceColumns[1].cellWidth);
  assert.ok(attendanceColumns[0].cellWidth > 7);
  assert.deepEqual(result.rotated, [['E01', 90], ['BM01', 90]]);
  assert.ok(result.texts.includes('location.locationType.1: Balaka North'));
  assert.ok(result.tables[1].head[0].every(({ content }) => content !== 'location.locationType.1'));
  assert.ok(result.tables[1].head[0].every(({ content }) => !content.endsWith('.phoneAccount')));
  assert.match(result.tables[1].head[0].at(-1).content, /trainingAttendance$/);
  assert.deepEqual(result.tablePages, [1, 2]);
  assert.equal(result.pages, 2);
  assert.equal(result.tables[1].styles.fontSize, result.tables[0].styles.fontSize);
  assert.equal(result.tables[1].headStyles.fontSize, 9);
  assert.equal(result.tables[1].styles.overflow, 'linebreak');
  assert.ok(result.textSizes.some(([text, size]) => text.endsWith('trainingName: Training A') && size === 9));
  assert.ok(result.texts.includes('projectBeneficiaries.logSheetPdf.topicKeyTitle'));
  assert.deepEqual(result.tables[0].head[0], ['topicKeyModule', 'topicKeyCode', 'topicKeyName']
    .map((key) => `projectBeneficiaries.logSheetPdf.${key}`));
  assert.deepEqual(result.tables[0].body, [
    ['Entrepreneurship', 'E01', 'Business Ideas'],
    ['Business Management', 'BM01', 'Business Records'],
  ]);
});

test('Training fits more topics per page and carries all remaining topic codes forward', () => {
  const makeTopics = (count) => Array.from({ length: count }, (_, index) => ({
    sequence: index + 1, code: `BM${String(index + 1).padStart(2, '0')}`,
  }));
  const topics = makeTopics(24);
  const compact = exportSheet({ projectType: 'TRAINING', trainingTopics: topics });
  assert.equal(compact.tables.length, 2);
  assert.deepEqual(compact.tables[1].head[1], topics.map(({ code }) => code));
  const { cellWidth } = Object.values(compact.tables[1].columnStyles).at(-1);
  assert.ok(cellWidth >= 4.5 && cellWidth < 7);

  const long = makeTopics(80);
  const paginated = exportSheet({ projectType: 'TRAINING', trainingTopics: long });
  assert.ok(paginated.tables.length > 2);
  assert.deepEqual(paginated.tables.slice(1).flatMap(({ head }) => head[1]), long.map(({ code }) => code));
  for (const table of paginated.tables.slice(1)) {
    const width = Object.values(table.columnStyles).reduce((sum, column) => sum + column.cellWidth, 0);
    assert.ok(Math.abs(width - 285) < 0.01);
  }
});

test('WORK logsheet preserves the original columns, font sizes and 24-day layout', () => {
  const result = exportSheet({ projectType: 'WORK', name: 'Work A', workingDays: 24 });
  assert.ok(result.texts.includes('projectBeneficiaries.logSheetPdf.title'));
  assert.ok(result.texts.includes('projectBeneficiaries.logSheetPdf.subtitle'));
  assert.deepEqual(result.tables[0].head[1], Array.from({ length: 24 }, (_, index) => `project.day\n${index + 1}`));
  assert.deepEqual(result.rotated, []);
  assert.ok(result.texts.every((text) => !text.startsWith('location.locationType.1:')));
  assert.match(result.tables[0].head[0].at(-1).content, /amountOfWorkDone$/);
  assert.ok(result.tables[0].head[0].some(({ content }) => content.endsWith('.phoneAccount')));
  assert.ok(result.tables[0].head[0].some(({ content }) => content === 'location.locationType.1'));
  assert.equal(result.tables[0].styles.fontSize, 5.7);
  assert.equal(result.tables[0].headStyles.fontSize, 5.3);
  assert.equal(result.tables.length, 1);
  assert.equal(result.pages, 1);
});
