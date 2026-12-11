const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const babel = require('../../openimis-fe_js/node_modules/@babel/core');
const React = require('../../openimis-fe_js/node_modules/react');

function load(file, dependencies = {}) {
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

const constants = load('constants.js');
const manager = (config) => ({ getConf: (_, key, fallback) => (key in config ? config[key] : fallback) });

test('location levels default to District and TA and accept a third level', () => {
  assert.equal(constants.getLocationLevels(manager({})), 2);
  assert.equal(constants.getLocationLevels(manager({ locationLevels: 3 })), 3);
  for (const invalid of [1, 4, 2.5, 'x', null]) {
    assert.equal(constants.getLocationLevels(manager({ locationLevels: invalid })), 2);
  }
});

function renderFilter(config, filters = {}) {
  const changes = [];
  const { default: Filter } = load('components/BenefitPlanProjectsFilter.js', {
    react: React,
    '@material-ui/core': { Grid: 'Grid' },
    '@material-ui/core/styles': { withStyles: () => (component) => component },
    '@openimis/fe-core': {
      decodeId: (id) => id, Filter: 'Filter', PublishedComponent: 'PublishedComponent',
      useModulesManager: () => manager(config),
    },
    '../constants': constants,
    '../pickers/ProjectStatusPicker': 'ProjectStatusPicker',
    '../pickers/ActivityPicker': 'ActivityPicker',
    '../pickers/HotspotPicker': 'HotspotPicker',
  });
  const element = Filter({ classes: {}, filters, onChangeFilters: (change) => changes.push(change) });
  const pickers = React.Children.toArray(element.props.children)
    .map((grid) => grid.props.children)
    .filter((child) => child?.props?.pubRef);
  return { pickers, changes };
}

test('the project filter shows a ward picker only with a third level', () => {
  assert.deepEqual(renderFilter({}).pickers.map((p) => p.props.pubRef),
    ['location.MwDistrictPicker', 'location.MwTAPicker']);
  assert.deepEqual(renderFilter({ locationLevels: 3 }).pickers.map((p) => p.props.pubRef),
    ['location.MwDistrictPicker', 'location.MwTAPicker', 'location.LocationPicker']);
});

test('a ward narrows the filter and clearing it falls back to the TA', () => {
  const ta = { uuid: 'ta-1' };
  const { pickers, changes } = renderFilter({ locationLevels: 3 }, { ta: { value: ta } });
  const ward = pickers[2];
  assert.equal(ward.props.locationLevel, 2);
  assert.equal(ward.props.parentLocation, ta);
  ward.props.onChange({ uuid: 'ward-1' });
  ward.props.onChange(null);
  const parentFilter = (change) => change.find((item) => item.id === 'parentLocation').filter;
  assert.equal(parentFilter(changes[0]), 'parentLocation: "ward-1", parentLocationLevel: 2');
  assert.equal(parentFilter(changes[1]), 'parentLocation: "ta-1", parentLocationLevel: 1');
});

test('choosing another TA clears the ward', () => {
  const { pickers, changes } = renderFilter({ locationLevels: 3 });
  pickers[1].props.onChange({ uuid: 'ta-2' });
  assert.deepEqual(changes[0].find((item) => item.id === 'ward'), { id: 'ward', value: null, filter: null });
});

const identity = (component) => component;
const Head = load('components/ProjectHeadPanel.js', {
  react: React, '@material-ui/core': { Grid: 'Grid' },
  '@material-ui/core/styles': { withTheme: identity, withStyles: () => identity },
  'react-intl': { injectIntl: identity },
  '@openimis/fe-core': { FormPanel: React.Component, NumberInput: 'NumberInput', TextInput: 'TextInput',
    PublishedComponent: 'PublishedComponent', formatMessage: (_, __, key) => key, withModulesManager: identity },
  '../constants': { ...constants, getMaxTargetBeneficiaries: () => 200 },
  '../pickers/ActivityPicker': 'ActivityPicker', '../pickers/TrainingModulePicker': 'TrainingModulePicker',
  '../pickers/ProjectStatusPicker': 'StatusPicker', '../pickers/HotspotPicker': 'HotspotPicker',
  '../pickers/UserPicker': 'UserPicker', '../util/trainingFormConfig': load('util/trainingFormConfig.js'),
}).default;
const nodes = (node) => !node || typeof node !== 'object' ? []
  : [node, ...React.Children.toArray(node.props?.children).flatMap(nodes)];

function renderForm(config, project) {
  const updates = [];
  const head = new Head({
    edited: project, project, classes: {}, intl: {}, readOnly: false, modulesManager: manager(config),
  });
  head.updateAttributes = (attributes) => updates.push(attributes);
  const levelPickers = ['location.MwDistrictPicker', 'location.MwTAPicker', 'location.LocationPicker'];
  const pickers = nodes(head.render()).filter((node) => levelPickers.includes(node.props?.pubRef));
  return { pickers, updates };
}

const city = { uuid: 'city', type: 'R', name: 'Blantyre' };
const constituency = { uuid: 'constituency', type: 'D', name: 'Blantyre City Central', parent: city };
const ward = { uuid: 'ward', type: 'W', name: 'Chilomoni', parent: constituency };

test('the form keeps District and TA as the project location by default', () => {
  const { pickers } = renderForm({}, { projectType: 'TRAINING', location: constituency });
  assert.deepEqual(pickers.map((p) => p.props.pubRef), ['location.MwDistrictPicker', 'location.MwTAPicker']);
  assert.equal(pickers[1].props.value, constituency);
});

test('with a third level the ward is the project location and the TA a step to it', () => {
  const { pickers, updates } = renderForm({ locationLevels: 3 }, { projectType: 'TRAINING', location: ward });
  assert.deepEqual(pickers.map((p) => p.props.label),
    ['location.locationType.0', 'location.locationType.1', 'location.locationType.2']);
  assert.equal(pickers[1].props.value, constituency);
  assert.equal(pickers[2].props.value, ward);
  assert.equal(pickers[2].props.parentLocation, constituency);
  pickers[1].props.onChange({ uuid: 'other-constituency' });
  pickers[2].props.onChange({ uuid: 'other-ward' });
  assert.deepEqual(updates[0], { ta: { uuid: 'other-constituency' }, location: null });
  assert.deepEqual(updates[1], { microCatchment: null, hotspot: null, location: { uuid: 'other-ward' } });
});

test('a project still at the TA leaves the ward empty to choose', () => {
  const { pickers } = renderForm({ locationLevels: 3 }, { projectType: 'TRAINING', location: constituency });
  assert.equal(pickers[1].props.value, constituency);
  assert.equal(pickers[2].props.value, null);
});
