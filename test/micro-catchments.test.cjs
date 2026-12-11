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

test('micro-catchments show unless the instance turns them off', () => {
  assert.equal(constants.showsMicroCatchments(manager({})), true);
  assert.equal(constants.showsMicroCatchments(undefined), true);
  assert.equal(constants.showsMicroCatchments(manager({ showMicroCatchments: true })), true);
  assert.equal(constants.showsMicroCatchments(manager({ showMicroCatchments: false })), false);
});

function filterPickers(config) {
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
  const element = Filter({ classes: {}, filters: {}, onChangeFilters: () => {} });
  return element.props.pickerFields.map((field) => field.name);
}

test('the project filter drops micro-catchment and hotspot when they are off', () => {
  assert.deepEqual(filterPickers({}), ['status', 'activity', 'microCatchment', 'hotspot']);
  assert.deepEqual(filterPickers({ showMicroCatchments: false }), ['status', 'activity']);
});
