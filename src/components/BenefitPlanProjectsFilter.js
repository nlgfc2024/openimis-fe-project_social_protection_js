import React from 'react';
import { Grid } from '@material-ui/core';
import { withStyles } from '@material-ui/core/styles';
import {
  decodeId,
  Filter,
  PublishedComponent,
  useModulesManager,
} from '@openimis/fe-core';
import {
  BENEFIT_PLAN_TYPE,
  CONTAINS_LOOKUP,
  MODULE_NAME,
  getLocationLevels,
  showsMicroCatchments,
} from '../constants';
import ProjectStatusPicker from '../pickers/ProjectStatusPicker';
import ActivityPicker from '../pickers/ActivityPicker';
import HotspotPicker from '../pickers/HotspotPicker';

const styles = (theme) => ({
  locationField: {
    padding: theme.spacing(1),
  },
});

function ProjectFilter({
  filters,
  onChangeFilters = () => {},
  standalone = false,
  classes,
}) {
  const modulesManager = useModulesManager();
  const locationLevels = getLocationLevels(modulesManager);
  const locationWidth = 12 / locationLevels;
  // Choosing a level clears the levels below it
  const clearBelow = (level) => (level < 2 && locationLevels > 2 ? [{ id: 'ward', value: null, filter: null }] : []);
  const filterValue = (key) => (
    filters?.[key]?.value ?? null
  );

  const handleDistrictChange = (v) => {
    onChangeFilters([{
      id: 'district',
      value: v,
      filter: null,
    }, {
      id: 'ta',
      value: null,
      filter: null,
    }, ...clearBelow(0), {
      id: 'parentLocation',
      value: v,
      filter: v ? `parentLocation: "${v.uuid}", parentLocationLevel: 0` : null,
    }]);
  };

  const handleTaChange = (v) => {
    onChangeFilters([{
      id: 'district',
      value: filterValue('district'),
      filter: null,
    }, {
      id: 'ta',
      value: v,
      filter: null,
    }, ...clearBelow(1), {
      id: 'parentLocation',
      value: v,
      filter: v ? `parentLocation: "${v.uuid}", parentLocationLevel: 1` : null,
    }]);
  };

  // A ward narrows the TA's filter; clearing it falls back to the TA
  const handleWardChange = (v) => {
    const parent = v || filterValue('ta');
    onChangeFilters([{
      id: 'ward',
      value: v,
      filter: null,
    }, {
      id: 'parentLocation',
      value: parent,
      filter: parent ? `parentLocation: "${parent.uuid}", parentLocationLevel: ${v ? 2 : 1}` : null,
    }]);
  };

  const handleBenefitPlanChange = (v) => {
    onChangeFilters([{
      id: 'benefitPlan',
      value: v,
      filter: v?.id ? `benefitPlan_Id: "${decodeId(v.id)}"` : null,
    }]);
  };

  const handleMicroCatchmentChange = (v) => {
    onChangeFilters([{
      id: 'microCatchment',
      value: v,
      filter: v?.id ? `microCatchment_Id: "${v.id}"` : null,
    }]);
  };

  const handleHotspotChange = (v) => {
    onChangeFilters([{
      id: 'hotspot',
      value: v,
      filter: v?.gqlId ? `hotspot_Id: "${v.gqlId}"` : null,
    }]);
  };

  const pickerFields = [
    ...(standalone ? [{
      name: 'benefitPlan',
      component: PublishedComponent,
      props: {
        type: BENEFIT_PLAN_TYPE.EVERY_TYPE,
        pubRef: 'socialProtection.BenefitPlanPicker',
        withNull: true,
        onChange: handleBenefitPlanChange,
      },
    }] : []),
    { name: 'status', component: ProjectStatusPicker, props: { nullLabel: 'any', withNull: true } },
    { name: 'activity', component: ActivityPicker },
    ...(showsMicroCatchments(modulesManager) ? [
      {
        name: 'microCatchment',
        component: PublishedComponent,
        props: {
          pubRef: 'location.MicroCatchmentPicker',
          onChange: handleMicroCatchmentChange,
        },
      },
      {
        name: 'hotspot',
        component: HotspotPicker,
        props: { onChange: handleHotspotChange },
      },
    ] : []),
  ];

  return (
    <Filter
      moduleName={MODULE_NAME}
      filters={filters}
      onChangeFilters={onChangeFilters}
      filterFields={[
        { name: 'name', label: 'project.name', lookup: CONTAINS_LOOKUP },
      ]}
      pickerFields={pickerFields}
      checkboxFields={[
        { name: 'isDeleted', label: 'project.isDeleted' },
      ]}
      checkboxesInOptionsRow
    >
      <Grid item xs={locationWidth} className={classes.locationField}>
        <PublishedComponent
          pubRef="location.MwDistrictPicker"
          value={filterValue('district')}
          withNull
          onChange={(v) => handleDistrictChange(v)}
        />
      </Grid>
      <Grid item xs={locationWidth} className={classes.locationField}>
        <PublishedComponent
          pubRef="location.MwTAPicker"
          parentLocation={filterValue('district')}
          value={filterValue('ta')}
          withNull
          onChange={(v) => handleTaChange(v)}
        />
      </Grid>
      {locationLevels > 2 && (
        <Grid item xs={locationWidth} className={classes.locationField}>
          <PublishedComponent
            pubRef="location.LocationPicker"
            locationLevel={2}
            parentLocation={filterValue('ta')}
            readOnly={!filterValue('ta')}
            value={filterValue('ward')}
            withNull
            onChange={(v) => handleWardChange(v)}
          />
        </Grid>
      )}
    </Filter>
  );
}

export default withStyles(styles)(ProjectFilter);
