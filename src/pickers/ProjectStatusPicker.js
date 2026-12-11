import React from 'react';
import { ConstantBasedPicker } from '@openimis/fe-core';
import { PROJECT_STATUS_LIST } from '../constants';

function ProjectStatusPicker(props) {
  const {
    required, readOnly, onChange, value, withLabel, withNull, nullLabel, statuses = PROJECT_STATUS_LIST,
  } = props;

  return (
    <ConstantBasedPicker
      module="projectSocialProtection"
      label="project.statusPicker"
      constants={statuses}
      required={required}
      readOnly={readOnly}
      onChange={onChange}
      value={value}
      withLabel={withLabel}
      withNull={withNull}
      nullLabel={nullLabel}
      shrinkLabel={value != null}
    />
  );
}

export default ProjectStatusPicker;
