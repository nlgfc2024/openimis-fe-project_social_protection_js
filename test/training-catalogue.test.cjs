const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const babel = require('../../openimis-fe_js/node_modules/@babel/core');

function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
  const { code } = babel.transformSync(source, {
    babelrc: false, configFile: false,
    presets: [require.resolve('../../openimis-fe_js/node_modules/@babel/preset-react')],
    plugins: [require.resolve('../../openimis-fe_js/node_modules/@babel/plugin-transform-modules-commonjs')],
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, (name) => {
    if (dependencies[name]) return dependencies[name];
    throw new Error(`Unexpected import ${name}`);
  });
  return module.exports;
}

const helpers = load('util/trainingCatalogue.js');
const moduleData = () => ({ name: 'Entrepreneurship', minimumAttendancePercentage: '80', programmes: [{ id: 'encoded-plan' }],
  topics: [{ id: 'topic-1', code: 'E01', name: 'Business idea' }, { id: 'topic-2', code: 'E02', name: 'Planning' }] });

test('topic reorder preserves original data, IDs and bounds', () => {
  const module = moduleData();
  const result = helpers.moveTopic(module.topics, 1, -1);
  assert.deepEqual(result.map((topic) => topic.id), ['topic-2', 'topic-1']);
  assert.equal(module.topics[0].id, 'topic-1');
  assert.equal(helpers.moveTopic(module.topics, 0, -1), module.topics);
  assert.equal(helpers.moveTopic(module.topics, 1, 1), module.topics);
});

test('module validation requires name, minimum attendance, programmes, topics with names', () => {
  assert.equal(helpers.validTrainingModule(moduleData()), true);
  for (const changes of [{ name: '  ' }, { name: 'X'.repeat(256) }, { programmes: [] }, { topics: [] },
    { topics: [{ name: '' }] }, { minimumAttendancePercentage: '' }, { minimumAttendancePercentage: '0' },
    { minimumAttendancePercentage: '100.5' }, { minimumAttendancePercentage: '80.123' }]) {
    assert.equal(helpers.validTrainingModule({ ...moduleData(), ...changes }), false);
  }
});

test('mutation payload sends complete ordered topics and decoded programme IDs', () => {
  const module = moduleData();
  module.name = ' Entrepreneurship ';
  module.minimumAttendancePercentage = ' 90.5 ';
  module.topics = [...helpers.moveTopic(module.topics, 1, -1), { key: 'local', code: ' E03 ', name: ' Marketing ' }];
  assert.deepEqual(helpers.trainingModuleInput(module, () => 'raw-plan-uuid'), {
    name: 'Entrepreneurship', minimumAttendancePercentage: '90.5', programmeIds: ['raw-plan-uuid'], topics: [
      { id: 'topic-2', name: 'Planning' },
      { id: 'topic-1', name: 'Business idea' },
      { name: 'Marketing' },
    ],
  });
});

test('GraphQL errors become readable text without rendering objects', () => {
  assert.equal(helpers.trainingCatalogueError({ payload: { errors: [{ message: 'Denied' }] } }, 'Failed'), 'Denied');
  assert.equal(helpers.trainingCatalogueError({}, 'Failed'), 'Failed');
  assert.equal(helpers.trainingCatalogueError({ status: 1, error: [{ message: 'Failed mutation', detail: 'Module is in use' }] }, 'Failed'), 'Module is in use');
});

const actions = load('trainingCatalogueActions.js', { '@openimis/fe-core': {
  graphql: (query) => ({ query }),
  graphqlMutation: (query, variables) => ({ query, variables }),
  formatPageQueryWithCount: (field, params, projection) => JSON.stringify({ field, params, projection }),
} });

test('create, edit and delete use typed mutation variables', () => {
  const input = { name: 'Business "skills"', programmeIds: ['plan'], topics: [{ code: 'E01', name: 'Idea' }] };
  const created = actions.saveTrainingModule(null, input);
  assert.match(created.query, /createTrainingModule/);
  assert.match(created.query, /CreateTrainingModuleInput!/);
  assert.deepEqual(created.variables.input, { ...input, clientMutationLabel: `Create Training module ${input.name}` });
  const updated = actions.saveTrainingModule('module-id', input);
  assert.match(updated.query, /updateTrainingModule/);
  assert.match(updated.query, /UpdateTrainingModuleInput!/);
  assert.deepEqual(updated.variables.input, { ...input, id: 'module-id', clientMutationLabel: `Update Training module ${input.name}` });
  const deleted = actions.deleteTrainingModule('module-id');
  assert.match(deleted.query, /DeleteTrainingModuleInput!/);
  assert.deepEqual(deleted.variables, { input: { id: 'module-id', clientMutationLabel: 'Delete Training module' } });
});

test('search retains programme filters and requests ordered topic details', () => {
  const request = actions.fetchTrainingModules(['benefitPlans_Id: "plan"', 'first: 10']);
  const query = JSON.parse(request.query);
  assert.equal(query.field, 'trainingModule');
  assert.deepEqual(query.params, ['benefitPlans_Id: "plan"', 'first: 10']);
  assert.ok(query.projection.some((field) => field.includes('topics {id, code, name, sequence}')));
});

const React = require('../../openimis-fe_js/node_modules/react');
const core = {
  useModulesManager: () => ({}), useTranslations: () => ({ formatMessage: (key) => key }),
  PublishedComponent: 'PublishedComponent', TextInput: 'TextInput', Filter: 'Filter',
  decodeId: () => 'raw-programme-id',
};
const constants = load('constants.js');

test('programme filter configures the existing Filter and decodes programme IDs', () => {
  const Filter = load('components/TrainingModulesFilter.js', {
    react: React, '@openimis/fe-core': core, '../constants': constants,
  }).default;
  let emitted;
  const tree = Filter({ filters: {}, onChangeFilters: (value) => { emitted = value; } });
  assert.deepEqual(tree.props.filterFields, []);
  assert.deepEqual(tree.props.checkboxFields, []);
  tree.props.pickerFields[0].props.onChange({ id: 'encoded-id' });
  assert.equal(emitted[0].filter, 'benefitPlans_Id: "raw-programme-id"');
  tree.props.pickerFields[0].props.onChange(null);
  assert.equal(emitted[0].filter, null);
});

test('topic editor supports add and reorder and hides editing controls when read-only', () => {
  const material = Object.fromEntries(['Button', 'Grid', 'IconButton', 'Table', 'TableBody', 'TableCell',
    'TableHead', 'TableRow', 'Tooltip'].map((name) => [name, name]));
  const dependencies = { '@material-ui/core/styles': { useTheme: () => ({ spacing: (value) => value * 8 }), makeStyles: () => () => ({}) }, react: React, '@openimis/fe-core': core, '@material-ui/core': material,
    '../constants': constants, '../util/trainingCatalogue': helpers };
  for (const icon of ['ArrowUpward', 'ArrowDownward', 'Delete']) dependencies[`@material-ui/icons/${icon}`] = () => null;
  const Head = load('components/TrainingModuleHeadPanel.js', dependencies).default;
  const nodes = (node) => !node || typeof node !== 'object' ? []
    : [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];
  let changed;
  const props = { edited: moduleData(), onEditedChanged: (value) => { changed = value; } };
  const elements = nodes(Head(props));
  assert.equal(elements.some((node) => node.props.children === 'trainingModules.topicCode'), false);
  const editing = nodes(Head({ ...props, edited: { ...props.edited, uuid: 'saved-module' } }));
  assert.equal(editing.find((node) => node.props.children === 'E01').type, 'TableCell');
  const nameField = elements.find((node) => node.type === 'TextInput'
    && node.props.inputProps?.['aria-label'] === 'trainingModules.topicName');
  assert.equal(nameField.props.placeholder, 'trainingModules.topicNamePlaceholder');
  assert.equal(nameField.props.label, undefined);
  nameField.props.onChange('Updated topic');
  assert.equal(changed.topics[0].name, 'Updated topic');
  elements.find((node) => node.type === 'Button').props.onClick();
  assert.equal(changed.topics.length, 3);
  const upButtons = elements.filter((node) => node.type === 'IconButton' && node.props['aria-label'] === 'trainingModules.moveUp');
  assert.equal(upButtons[0].props.disabled, true);
  upButtons[1].props.onClick();
  assert.deepEqual(changed.topics.map((topic) => topic.id), ['topic-2', 'topic-1']);
  const readonly = nodes(Head({ ...props, readOnly: true }));
  assert.equal(readonly.some((node) => node.type === 'Button' || node.type === 'IconButton'), false);
  assert.ok(readonly.filter((node) => node.type === 'TextInput').every((node) => node.props.readOnly));
});

test('dialog save remains available for retry after a failed save', async () => {
  const states = [];
  let cursor = 0;
  let fail = true;
  let saves = 0;
  let deployment = 'TRAINING';
  const fakeReact = { ...React,
    useState: (initial) => {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next) => { states[index] = typeof next === 'function' ? next(states[index]) : next; }];
    },
    useEffect: () => {}, useCallback: (callback) => callback, useRef: (current) => ({ current }),
  };
  const Page = load('pages/TrainingModulesPage.js', {
    react: fakeReact,
    'react-redux': {
      useSelector: (select) => select({ core: { user: { i_user: { rights: [208001, 208002] } } } }),
      useDispatch: () => async () => {
        saves += 1;
        return fail ? { status: 1, error: [{ detail: 'Duplicate topic code' }] } : { status: 2 };
      },
    },
    '@material-ui/core': Object.fromEntries(['Button', 'Dialog', 'DialogActions', 'DialogContent',
      'DialogContentText', 'DialogTitle', 'IconButton', 'Typography'].map((name) => [name, name])),
    '@material-ui/icons/Add': () => null, '@material-ui/icons/Edit': () => null, '@material-ui/icons/Delete': () => null,
    '@openimis/fe-core': { ...core, Form: 'Form', Searcher: 'Searcher' },
    '../constants': constants, '../components/TrainingModulesFilter': () => null,
    '../components/TrainingModuleHeadPanel': 'TrainingModuleHeadPanel',
    '../trainingCatalogueActions': { saveTrainingModule: () => ({ type: 'save' }) },
    '@material-ui/core/styles': { useTheme: () => ({ spacing: (value) => value * 8 }), makeStyles: () => () => ({}) },
    '../util/trainingCatalogue': helpers,
    '../util/projectDeployment': { isTrainingDeployment: () => deployment === 'TRAINING' },
  }).default;
  const nodes = (node) => !node || typeof node !== 'object' ? []
    : [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];
  const render = () => { cursor = 0; return nodes(Page()); };
  render().find((node) => node.type === 'Searcher').props.searcherActions[0].onClick();
  render().find((node) => node.type === 'TrainingModuleHeadPanel').props.onEditedChanged(moduleData());
  const saveButton = () => React.Children.toArray(
    render().find((node) => node.type === 'DialogActions').props.children,
  ).at(-1);
  assert.equal(saveButton().props.disabled, false);
  await saveButton().props.onClick();
  const elements = render();
  assert.equal(elements.find((node) => node.type === 'TrainingModuleHeadPanel').props.readOnly, false);
  assert.ok(elements.some((node) => node.type === 'Typography' && node.props.children === 'Duplicate topic code'));
  fail = false;
  assert.equal(saveButton().props.children, 'trainingModules.save');
  assert.equal(saveButton().props.disabled, false);
  await saveButton().props.onClick();
  assert.equal(render().some((node) => node.type === 'TrainingModuleHeadPanel'), false);
  assert.equal(saves, 2);
  deployment = 'WORK';
  assert.deepEqual(render(), []);
  assert.equal(saves, 2);
});


test('Training menu requires deployment type and catalogue permission after core boot', () => {
  let deployment = 'WORK';
  const source = fs.readFileSync(path.join(__dirname, '../src/index.js'), 'utf8');
  const { code } = babel.transformSync(source, {
    babelrc: false, configFile: false,
    presets: [require.resolve('../../openimis-fe_js/node_modules/@babel/preset-react')],
    plugins: [require.resolve('../../openimis-fe_js/node_modules/@babel/plugin-transform-modules-commonjs')],
  });
  const output = { exports: {} };
  new Function('module', 'exports', 'require', code)(output, output.exports, (name) => {
    if (name === 'react') return React;
    if (name === '@openimis/fe-core') return { FormattedMessage: () => null,
      useModulesManager: () => ({ getConf: () => deployment }) };
    if (name === 'flat') return (value) => value;
    if (name === './constants') return constants;
    if (name === './util/projectDeployment') return load('util/projectDeployment.js');
    return () => null;
  });
  const config = output.exports.ProjectSocialProtectionModule({});
  const menu = config['admin.MainMenu'][0];
  assert.equal(menu.filter([208001]), false);
  config['core.Boot'][0]();
  assert.equal(menu.filter([208001]), false);
  deployment = 'TRAINING';
  assert.equal(menu.filter([208001]), true);
  assert.equal(menu.filter([]), false);
  deployment = undefined;
  assert.equal(menu.filter([208001]), false);
});
