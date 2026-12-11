const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const babel = require('../../openimis-fe_js/node_modules/@babel/core');
const React = require('../../openimis-fe_js/node_modules/react');

test('module completion counts only ticked snapshot topics and updates with checkbox edits', () => {
  const { trainingCompletionColumns } = load('util/trainingAttendance.js', {});
  const topics = [
    { sequence: 3, module: { id: 'b', name: 'Business' } },
    { sequence: 2, module: { id: 'a', name: 'Entrepreneurship' } },
    { sequence: 1, module: { id: 'a', name: 'Entrepreneurship' } },
  ];
  const columns = trainingCompletionColumns(topics, true);
  assert.deepEqual(columns.map((column) => column.title), ['Entrepreneurship', 'Business']);
  const row = { attendanceDirty: true, projectTimeEntriesDict: { day1: { percentComplete: 100 }, day2: { percentComplete: 0 } } };
  assert.equal(columns[0].render(row), '1/2 (50.0%)');
  assert.equal(columns[1].render(row), '0/1 (0.0%)');
  row.projectTimeEntriesDict.day2.percentComplete = 100;
  assert.equal(columns[0].render(row), '2/2 (100.0%)');
  row.projectTimeEntriesDict.day1.percentComplete = null;
  assert.equal(columns[0].render(row), '1/2 (50.0%)');
  assert.equal(columns[0].editable, 'never');
  assert.deepEqual(trainingCompletionColumns([]), []);
});

test('saved completion uses backend percentages; only dirty rows in an open editor get a preview', () => {
  const { trainingCompletionColumns } = load('util/trainingAttendance.js', {});
  const topics = Array.from({ length: 44 }, (_, index) => ({ sequence: index + 1, module: { id: 'module', name: 'Module' } }));
  const row = { moduleCompletion: [{ module: { id: 'module' }, tickedTopics: 35, totalTopics: 44, percentage: 100 * 35 / 44 }],
    projectTimeEntriesDict: Object.fromEntries(topics.map((topic) => [`day${topic.sequence}`, { percentComplete: 100 }])) };
  const saved = trainingCompletionColumns(topics)[0];
  const editor = trainingCompletionColumns(topics, true)[0];
  assert.equal(saved.render(row), '35/44 (79.5%)');
  assert.equal(editor.render(row), '35/44 (79.5%)');
  row.attendanceDirty = true;
  assert.equal(editor.render(row), '44/44 (100.0%)');
  assert.equal(saved.render(row), '35/44 (79.5%)');
  row.moduleCompletion[0].percentage = 79.999;
  assert.equal(saved.render(row), '35/44 (79.9%)');
  assert.equal(saved.render({}), '\u2014');
});

test('attendance dirty tracking returns to saved values when edits are undone', () => {
  const { hasAttendanceChanges } = load('util/trainingAttendance.js', {});
  const saved = { day1: { percentComplete: 100 }, day2: { percentComplete: 0 } };
  assert.equal(hasAttendanceChanges(saved, saved), false);
  assert.equal(hasAttendanceChanges({ ...saved, day1: { percentComplete: 0 } }, saved), true);
  assert.equal(hasAttendanceChanges({ ...saved, day1: { percentComplete: '100' } }, saved), false);
  assert.equal(hasAttendanceChanges({ day1: { percentComplete: 0 } }, {}), true);
  assert.equal(hasAttendanceChanges({ day1: { percentComplete: '' } }, {}), false);
});

test('both enrollment reducers preserve backend module completion for the grid', () => {
  const core = { decodeId: (id) => id, parseData: (data) => data.edges.map(({ node }) => node),
    pageInfo: () => ({}), formatGraphQLError: () => null };
  const actionTypes = Object.fromEntries(['CLEAR', 'ERROR', 'REQUEST', 'SUCCESS'].map((key) => [key, (type) => `${type}_${key}`]));
  const { default: reducer, ACTION_TYPE } = load('reducer.js', { '@openimis/fe-core': core, './util/action-type': actionTypes });
  const moduleCompletion = [{ module: { id: 'module', name: 'Module' }, tickedTopics: 35, totalTopics: 44, percentage: 79.545 }];
  for (const [type, connection, relation, resultKey] of [
    [ACTION_TYPE.SEARCH_PROJECT_BENEFICIARIES, 'beneficiaryProjectEnrollment', 'beneficiary', 'projectBeneficiaries'],
    [ACTION_TYPE.SEARCH_PROJECT_GROUP_BENEFICIARIES, 'groupBeneficiaryProjectEnrollment', 'groupBeneficiary', 'projectGroupBeneficiaries'],
  ]) {
    const state = reducer(undefined, { type: actionTypes.SUCCESS(type), payload: { data: {
      [connection]: { edges: [{ node: { id: 'enrollment', [relation]: { id: 'beneficiary', jsonExt: {} }, moduleCompletion } }] },
    } } });
    assert.deepEqual(state[resultKey][0].moduleCompletion, moduleCompletion);
  }
});

test('Training attendance columns use snapshot topic codes in sequence; Work keeps day numbers', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/components/BeneficiaryTable.js'), 'utf8');
  const fragment = source.slice(source.indexOf('const getWorkDayColumns ='), source.indexOf('function BeneficiaryTable('));
  const { code } = babel.transformSync(fragment, { babelrc: false, configFile: false,
    presets: [require.resolve('../../openimis-fe_js/node_modules/@babel/preset-react')] });
  const { trainingTopicColumnLabel } = load('util/trainingSetup.js', {});
  const columns = new Function('DEFAULT_MAX_WORKING_DAYS', 'trainingTopicColumnLabel',
    `${code}; return getWorkDayColumns;`)(200, trainingTopicColumnLabel);
  const theme = { palette: { primary: { dark: '#000' }, divider: '#ccc' } };
  const topics = [{ sequence: 2, code: 'BM01' }, { sequence: 1, code: 'E01' }];
  const training = columns((key) => key, () => {}, 2, 1, true, theme, 'TRAINING', topics);
  assert.deepEqual(training.map((column) => column.title), ['E01', 'BM01']);
  assert.deepEqual(training.map((column) => column.field), [
    'projectTimeEntriesDict.day1.percentComplete', 'projectTimeEntriesDict.day2.percentComplete']);
  for (const count of [18, 29]) {
    const programmeTopics = Array.from({ length: count }, (_, i) => ({
      sequence: i + 1, code: `T${String(i + 1).padStart(2, '0')}`, name: `Topic ${i + 1}`,
    }));
    const programmeColumns = columns((key) => key, () => {}, count, 10, true, theme, 'TRAINING', programmeTopics);
    assert.equal(programmeColumns.length, count);
    assert.deepEqual(programmeColumns.map((column) => column.title), programmeTopics.map((topic) => topic.code));
    assert.ok(programmeColumns.every((column) => typeof column.editComponent === 'function'));
    assert.equal(programmeColumns.at(-1).field, `projectTimeEntriesDict.day${count}.percentComplete`);
  }
  const work = columns((key) => key, () => {}, 2, 200, true, theme, 'WORK', topics);
  assert.deepEqual(work.map((column) => column.title), ['1', '2']);
});

function load(file, dependencies) {
  const { code } = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src', file), 'utf8'), {
    babelrc: false, configFile: false,
    presets: [require.resolve('../../openimis-fe_js/node_modules/@babel/preset-react')],
    plugins: [require.resolve('../../openimis-fe_js/node_modules/@babel/plugin-transform-modules-commonjs')],
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, (name) => {
    if (dependencies[name]) return dependencies[name];
    throw new Error(`Unexpected dependency ${name}`);
  });
  return module.exports;
}

function pickerHarness({ value, readOnly = false, fail = false, autoSelectProgrammeModules = false,
  programmeId = 'encoded-plan', locked = readOnly, renderControl = true,
  drafts = { readTrainingModuleDraft: () => null, saveTrainingModuleDraft: () => {} } } = {}) {
  const states = [];
  let cursor = 0;
  let effect;
  let currentValue = value;
  const updates = [];
  const requests = [];
  const ref = { current: null };
  const dispatch = async (params) => {
    requests.push(params);
    if (fail) throw new Error('Network unavailable');
    return { payload: { data: { projectProgrammeModules: [
      { id: 'encoded-a', name: 'A', topicCount: 2 }, { id: 'encoded-b', name: 'B', topicCount: 2 },
    ] } } };
  };
  const Picker = load('pickers/TrainingModulePicker.js', {
    react: { ...React,
      useState: (initial) => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next) => { states[index] = next; }];
      },
      useRef: () => ref, useEffect: (callback) => { effect = callback; },
    },
    'react-redux': { useDispatch: () => dispatch },
    '@material-ui/core': { TextField: 'TextField', Typography: 'Typography' },
    '@openimis/fe-core': { Autocomplete: 'Autocomplete', decodeId: (id) => id.replace('encoded-', ''),
      useModulesManager: () => ({}), useTranslations: () => ({ formatMessage: (key) => key }) },
    '../actions': { fetchProgrammeModules: (id) => id },
    '../constants': { MODULE_NAME: 'projectSocialProtection' },
    '../util/trainingSetup': load('util/trainingSetup.js', {}),
    '../util/trainingModuleDraft': drafts,
  }).default;
  const render = () => {
    cursor = 0;
    return Picker({ programmeId, value: currentValue, savedModules: value, readOnly, locked,
      renderControl, autoSelectProgrammeModules,
      onStateChange: (update) => { updates.push(update); if ('trainingModules' in update) currentValue = update.trainingModules; } });
  };
  return { render, run: () => effect(), updates, requests };
}

const nodes = (node) => !node || typeof node !== 'object' ? []
  : [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];

test('read-only module display loads the programme query once and derives all modules', async () => {
  const harness = pickerHarness();
  harness.render(); harness.run();
  await new Promise(setImmediate);
  assert.equal(harness.requests.length, 1);
  assert.ok(harness.requests[0] === 'encoded-plan');
  const update = harness.updates.at(-1);
  assert.equal(update.trainingModuleLoading, false);
  assert.deepEqual(update.trainingModules.map((module) => module.id), ['a', 'b']);
  assert.equal(update.trainingModules[0].topicCount, 2);
});

test('saved programme module membership is editable and reports changes', async () => {
  const harness = pickerHarness({ value: [{ id: 'b', name: 'Snapshot B', topicCount: 1 }] });
  harness.render(); harness.run();
  await new Promise(setImmediate);
  assert.equal('trainingModules' in harness.updates.at(-1), false);
  const picker = nodes(harness.render()).find((node) => node.type === 'Autocomplete');
  assert.equal(picker.props.value[0].name, 'Snapshot B');
  assert.equal(picker.props.readOnly, false);
  picker.props.onChange([{ id: 'a', name: 'A', topicCount: 2 }]);
  assert.deepEqual(harness.updates.at(-1).trainingModules.map((module) => module.id), ['a']);
  picker.props.onChange([]);
  assert.deepEqual(harness.updates.at(-1).trainingModules, []);
});

test('new Training preselects programme modules for empty initial values; existing selections stay unchanged', async () => {
  for (const value of [null, []]) {
    const harness = pickerHarness({ value, autoSelectProgrammeModules: true });
    harness.render(); harness.run();
    await new Promise(setImmediate);
    assert.deepEqual(harness.updates.at(-1).trainingModules.map((module) => module.id), ['a', 'b']);
    const picker = nodes(harness.render()).find((node) => node.type === 'Autocomplete');
    assert.equal(picker.props.readOnly, false);
    assert.equal(typeof picker.props.onChange, 'function');
  }
  const existing = pickerHarness({ value: [] });
  existing.render(); existing.run();
  await new Promise(setImmediate);
  assert.equal('trainingModules' in existing.updates.at(-1), false);
});

test('refresh restores only draft modules for the same programme, including an empty selection', async () => {
  const cached = new Map();
  const drafts = {
    readTrainingModuleDraft: (id) => cached.has(id) ? cached.get(id) : null,
    saveTrainingModuleDraft: (id, modules) => cached.set(id, modules.map((module) => module.id)),
  };
  const create = async (props = {}) => {
    const harness = pickerHarness({ autoSelectProgrammeModules: true, drafts, ...props });
    harness.render(); harness.run();
    await new Promise(setImmediate);
    return harness;
  };
  const first = await create();
  nodes(first.render()).find((node) => node.type === 'Autocomplete').props.onChange([{ id: 'b' }]);
  const refreshed = await create();
  assert.deepEqual(refreshed.updates.at(-1).trainingModules.map((module) => module.id), ['b']);
  const other = await create({ programmeId: 'other-programme' });
  assert.deepEqual(other.updates.at(-1).trainingModules.map((module) => module.id), ['a', 'b']);
  nodes(refreshed.render()).find((node) => node.type === 'Autocomplete').props.onChange([]);
  assert.deepEqual((await create()).updates.at(-1).trainingModules, []);
  for (const props of [{ readOnly: true, locked: false }, { renderControl: false }]) {
    assert.deepEqual((await create(props)).updates.at(-1).trainingModules.map((module) => module.id), ['a', 'b']);
  }
  const existing = await create({ autoSelectProgrammeModules: false, value: [{ id: 'a' }] });
  assert.equal('trainingModules' in existing.updates.at(-1), false);
});

test('draft storage persists only module IDs and tolerates unavailable or invalid storage', () => {
  const previousWindow = global.window;
  const saved = new Map();
  const drafts = load('util/trainingModuleDraft.js', {});
  try {
    global.window = { sessionStorage: {
      getItem: (key) => saved.has(key) ? saved.get(key) : null,
      setItem: (key, value) => saved.set(key, value), removeItem: (key) => saved.delete(key),
    } };
    assert.equal(drafts.readTrainingModuleDraft('rmep'), null);
    drafts.saveTrainingModuleDraft('rmep', [{ id: 'b', name: 'Not persisted' }]);
    assert.deepEqual(drafts.readTrainingModuleDraft('rmep'), ['b']);
    assert.equal(drafts.readTrainingModuleDraft('upg'), null);
    assert.equal([...saved.values()][0], '["b"]');
    drafts.clearTrainingModuleDraft('rmep');
    assert.equal(drafts.readTrainingModuleDraft('rmep'), null);
    saved.set('projectSocialProtection.trainingModuleDraft.rmep', '{bad json');
    assert.equal(drafts.readTrainingModuleDraft('rmep'), null);
    saved.set('projectSocialProtection.trainingModuleDraft.rmep', '[{}]');
    assert.equal(drafts.readTrainingModuleDraft('rmep'), null);
    global.window = { get sessionStorage() { throw new Error('Disabled'); } };
    assert.equal(drafts.readTrainingModuleDraft('rmep'), null);
    assert.doesNotThrow(() => drafts.saveTrainingModuleDraft('rmep', []));
    assert.doesNotThrow(() => drafts.clearTrainingModuleDraft('rmep'));
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});

test('locked picker preserves deleted catalogue snapshots without querying or resetting', () => {
  const harness = pickerHarness({ value: [{ id: 'deleted', name: 'Saved module' }], readOnly: true });
  const tree = harness.render(); harness.run();
  assert.equal(harness.requests.length, 0);
  assert.equal(harness.updates.length, 0);
  const picker = nodes(tree).find((node) => node.type === 'Autocomplete');
  assert.equal(picker.props.readOnly, true);
  picker.props.onChange([]);
  assert.equal(harness.updates.length, 0);
  assert.equal(picker.props.value[0].name, 'Saved module');
  assert.equal(nodes(tree).some((node) => node.props.children === 'project.trainingModules.locked'), false);
});

test('picker exposes load errors and prevents save while catalogue is unavailable', async () => {
  const harness = pickerHarness({ fail: true });
  harness.render(); harness.run();
  await new Promise(setImmediate);
  assert.equal(harness.updates.at(-1).trainingModuleLoadError, true);
  assert.equal(nodes(harness.render()).find((node) => node.type === 'Autocomplete').props.error, true);
});

test('opening and typing in the shared autocomplete does not refetch or crash', async () => {
  const harness = pickerHarness();
  harness.render(); harness.run();
  await new Promise(setImmediate);
  const picker = nodes(harness.render()).find((node) => node.type === 'Autocomplete');
  const states = [], effects = [];
  let cursor = 0;
  const identity = (component) => component;
  const SharedAutocomplete = load('../../openimis-fe-core_js/src/components/inputs/Autocomplete.js', {
    react: { ...React,
      useState: (initial) => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next) => { states[index] = next; }];
      },
      useEffect: (effect) => effects.push(effect),
    },
    '@material-ui/core/styles': { withTheme: identity, withStyles: () => identity },
    '@material-ui/lab': { Autocomplete: 'MuiAutocomplete' },
    '@material-ui/core': { TextField: 'TextField' },
    '../../helpers/hooks': { useDebounceCb: (callback) => callback },
    '../../helpers/i18n': { useTranslations: () => ({ formatMessage: (key) => key }) },
    '../../helpers/modules': { useModulesManager: () => ({ getConf: (_, __, fallback) => fallback }) },
  }).default;
  SharedAutocomplete(picker.props).props.onOpen();
  cursor = 0; effects.length = 0;
  const opened = SharedAutocomplete(picker.props);
  assert.doesNotThrow(() => effects[0]());
  assert.doesNotThrow(() => opened.props.onInputChange(null, 'business'));
  assert.equal(harness.requests.length, 1);
});

test('form switches Training to module selection and a derived read-only topic count', () => {
  const identity = (component) => component;
  const Head = load('components/ProjectHeadPanel.js', {
    react: React, '@material-ui/core': { Grid: 'Grid' },
    '@material-ui/core/styles': { withTheme: identity, withStyles: () => identity },
    'react-intl': { injectIntl: identity },
    '@openimis/fe-core': { FormPanel: React.Component, NumberInput: 'NumberInput', TextInput: 'TextInput',
      PublishedComponent: 'PublishedComponent', formatMessage: (_, __, key) => key, withModulesManager: identity },
    '../constants': { MODULE_NAME: 'projectSocialProtection', getMaxTargetBeneficiaries: () => 200, getLocationLevels: () => 2 },
    '../pickers/ActivityPicker': 'ActivityPicker', '../pickers/TrainingModulePicker': 'TrainingModulePicker',
    '../pickers/ProjectStatusPicker': 'StatusPicker', '../pickers/HotspotPicker': 'HotspotPicker',
    '../pickers/UserPicker': 'UserPicker',
    '../util/trainingFormConfig': load('util/trainingFormConfig.js', {}),
  }).default;
  let current;
  const render = (edited) => {
    current = edited;
    return nodes(new Head({ edited, intl: {}, classes: {}, readOnly: false,
      onEditedChanged: (change) => { current = typeof change === 'function' ? change(current) : change; },
    }).render());
  };
  const training = render({ projectType: 'TRAINING', trainingModules: [{ topicCount: 2 }, { topicCount: 3 }] });
  assert.ok(training.some((node) => node.type === 'TrainingModulePicker'));
  assert.equal(training.some((node) => node.type === 'ActivityPicker'), false);
  const count = training.find((node) => node.type === 'NumberInput' && node.props.label === 'project.topicCount');
  assert.equal(count.props.value, 5);
  assert.equal(count.props.readOnly, true);
  // Module loading must merge into current form state, including changes made
  // after the head panel rendered, rather than its asynchronous local copy.
  current = { ...current, name: 'Typed while modules load' };
  training.find((node) => node.type === 'TrainingModulePicker').props.onStateChange({ trainingModuleLoading: true });
  assert.equal(current.projectType, 'TRAINING');
  assert.equal(current.name, 'Typed while modules load');
  assert.equal(current.trainingModuleLoading, true);
  const work = render({ projectType: 'WORK', workingDays: 10 });
  assert.ok(work.some((node) => node.type === 'ActivityPicker'));
  assert.equal(work.some((node) => node.type === 'TrainingModulePicker'), false);
  assert.equal(work.find((node) => node.type === 'NumberInput' && node.props.label === 'project.workingDays').props.readOnly, false);
  assert.equal(render({ projectType: 'TRAINING', trainingModulesLocked: true })
    .find((node) => node.type === 'TrainingModulePicker').props.readOnly, true);
});

test('restoring a checkbox restores the original attendance value', () => {
  const { attendanceCheckboxValue, hasAttendanceChanges } = load('util/trainingAttendance.js', {});
  for (const original of [undefined, null, 0, 50, '100']) {
    const snapshot = { day1: { percentComplete: original } };
    const checked = Number(original) > 0;
    const current = (value) => ({ day1: { percentComplete: value } });
    assert.equal(hasAttendanceChanges(current(attendanceCheckboxValue(!checked, original)), snapshot), true);
    assert.equal(hasAttendanceChanges(current(attendanceCheckboxValue(checked, original)), snapshot), false);
  }
});
