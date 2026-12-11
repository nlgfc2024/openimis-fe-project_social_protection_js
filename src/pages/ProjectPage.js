import React, { useState, useEffect, useRef, useCallback } from 'react';
import _ from 'lodash';
import {
  Form,
  formatMessage,
  formatMessageWithValues,
  withModulesManager,
  coreAlert,
  coreConfirm,
  clearConfirm,
  journalize,
  useHistory,
} from '@openimis/fe-core';
import { injectIntl } from 'react-intl';
import { bindActionCreators } from 'redux';
import { connect, useDispatch } from 'react-redux';
import { Typography } from '@material-ui/core';
import { withTheme, withStyles } from '@material-ui/core/styles';
import DeleteIcon from '@material-ui/icons/Delete';
import UndoIcon from '@material-ui/icons/Undo';

import {
  fetchProject,
  fetchTrainingFormConfiguration,
  updateProject,
  deleteProject,
  undoDeleteProject,
} from '../actions';
import { ACTION_TYPE } from '../reducer';
import ProjectHeadPanel from '../components/ProjectHeadPanel';
import { isSessionDateOrderValid, isTrainingNameValid, isProjectRequiredFieldsMissing, persistedProjectData } from '../util/trainingSetup';
import ProjectTabPanel from '../components/ProjectTabPanel';
import { parseTrainingFormConfig, trainingCreationFieldsMissing, trainingTargetInRange } from '../util/trainingFormConfig';
import {
  RIGHT_BENEFIT_PLAN_UPDATE,
  PROJECT_BENEFICIARIES_TAB_VALUE,
  MIN_TARGET_BENEFICIARIES,
  getMaxTargetBeneficiaries,
} from '../constants';

const styles = (theme) => ({
  page: theme.page,
  form: {
    paper: theme.paper.classes,
  },
});

function ProjectPage({
  intl,
  classes,
  rights,
  modulesManager,
  projectUuid,
  project,
  fetchProject,
  updateProject,
  deleteProject,
  undoDeleteProject,
  submittingMutation,
  mutation,
  coreAlert,
  coreConfirm,
  clearConfirm,
  confirmed,
  journalize,
}) {
  const history = useHistory();
  const maxTargetBeneficiaries = getMaxTargetBeneficiaries(modulesManager);

  const [benefitPlanName, setBenefitPlanName] = useState();
  const [confirmedAction, setConfirmedAction] = useState(() => null);

  const [editedProject, setEditedProject] = useState({});
  const [reset, setReset] = useState(() => false);
  const [trainingFormConfig, setTrainingFormConfig] = useState(null);
  const [configurationError, setConfigurationError] = useState(false);

  const [activeTab, setActiveTab] = useState(PROJECT_BENEFICIARIES_TAB_VALUE);

  const dispatch = useDispatch();
  const refreshProject = useCallback(() => fetchProject(modulesManager, [`id: "${project?.id || projectUuid}"`]),
    [fetchProject, modulesManager, project?.id, projectUuid]);

  const prevSubmittingMutationRef = useRef();

  useEffect(() => {
    let active = true;
    setTrainingFormConfig(null);
    setConfigurationError(false);
    if (project?.projectType === 'TRAINING' && project?.benefitPlan?.id) {
      dispatch(fetchTrainingFormConfiguration(project.benefitPlan.id)).then((response) => {
        if (!active) return;
        if (response?.error || response?.payload?.errors?.length) throw new Error(formatMessage(intl, 'projectSocialProtection', 'project.trainingFormConfig.error'));
        setTrainingFormConfig(parseTrainingFormConfig(response?.payload?.data?.projectTrainingFormConfig));
      }).catch(() => { if (active) setConfigurationError(true); });
    }
    return () => { active = false; };
  }, [dispatch, project?.id, project?.benefitPlan?.id, project?.projectType]);

  useEffect(() => {
    if (projectUuid) {
      fetchProject(modulesManager, [`id: "${projectUuid}"`]);
    }
  }, [projectUuid]);

  useEffect(() => {
    if (projectUuid && project) {
      setEditedProject(project);
    }
    if (!projectUuid && project?.id) {
      const benefitPlanRoute = modulesManager.getRef('socialProtection.route.benefitPlan');
      const projectRoute = modulesManager.getRef('projectSocialProtection.route.project');
      const benefitPlanId = project?.benefitPlan?.id || project?.benefit_plan?.id;
      history.replace(`/${benefitPlanRoute}/${benefitPlanId}/${projectRoute}/${project.id}`);
      setReset(true);
    }
  }, [project]);

  useEffect(() => {
    if (confirmed && confirmedAction) confirmedAction();
    return () => confirmed && clearConfirm(null);
  }, [confirmed]);

  const back = () => history.goBack();

  useEffect(() => {
    if (prevSubmittingMutationRef.current && !submittingMutation) {
      journalize(mutation);
      if ([
        ACTION_TYPE.DELETE_PROJECT,
        ACTION_TYPE.UNDO_DELETE_PROJECT,
      ].includes(mutation?.actionType)) {
        back();
      } else if (mutation?.actionType === ACTION_TYPE.UPDATE_PROJECT) {
        coreAlert(
          formatMessage(intl, 'projectSocialProtection', 'project.update.success.title'),
          formatMessageWithValues(intl, 'projectSocialProtection', 'project.update.success.message', {
            name: editedProject?.name || project?.name,
          }),
        );
        if (project?.id) {
          fetchProject(modulesManager, [`id: "${project.id}"`]);
        }
      }
    }
  }, [
    submittingMutation,
    mutation,
    modulesManager,
    project,
    projectUuid,
    fetchProject,
    coreAlert,
    intl,
    editedProject?.name,
  ]);

  useEffect(() => {
    prevSubmittingMutationRef.current = submittingMutation;
  });

  const isMandatoryFieldsEmpty = () => editedProject.projectType === 'TRAINING'
    ? trainingCreationFieldsMissing(editedProject, trainingFormConfig) : isProjectRequiredFieldsMissing(editedProject);

  const isTargetBeneficiariesInRange = () => {
    if (editedProject.projectType === 'TRAINING') return trainingTargetInRange(editedProject, trainingFormConfig, maxTargetBeneficiaries);
    const target = Number(editedProject?.targetBeneficiaries);
    return Number.isFinite(target)
      && target >= (editedProject.projectType === 'TRAINING' ? 1 : MIN_TARGET_BENEFICIARIES)
      && target <= maxTargetBeneficiaries;
  };

  const doesProjectChange = () => {
    if (_.isEqual(persistedProjectData(project), persistedProjectData(editedProject))) return false;
    return true;
  };

  const canSave = () => !isMandatoryFieldsEmpty()
    && isSessionDateOrderValid(editedProject)
    && isTrainingNameValid(editedProject)
    && isTargetBeneficiariesInRange()
    && doesProjectChange();

  const showTargetBeneficiariesRangeError = Boolean(editedProject?.targetBeneficiaries)
    && !isTargetBeneficiariesInRange();

  const handleSave = () => {
    updateProject(
      editedProject,
      formatMessageWithValues(
        intl,
        'projectSocialProtection',
        'project.update.mutationLabel',
        editedProject,
      ),
    );
  };

  const deleteProjectCallback = () => deleteProject(
    project,
    formatMessageWithValues(intl, 'projectSocialProtection', 'project.delete.mutationLabel', {
      name: project?.name,
    }),
  );

  const openDeleteConfirmDialog = () => {
    setConfirmedAction(() => deleteProjectCallback);
    coreConfirm(
      formatMessageWithValues(intl, 'projectSocialProtection', 'project.delete.confirm.title', {
        name: project?.name,
      }),
      formatMessage(intl, 'projectSocialProtection', 'project.delete.confirm.message'),
    );
  };

  const undoProjectCallback = () => undoDeleteProject(
    project,
    formatMessageWithValues(intl, 'projectSocialProtection', 'project.undo.mutationLabel', {
      name: project?.name,
    }),
  );

  const openUndoConfirmDialog = () => {
    setConfirmedAction(() => undoProjectCallback);
    coreConfirm(
      formatMessageWithValues(intl, 'projectSocialProtection', 'project.undo.confirm.title', {
        name: project?.name,
      }),
      formatMessage(intl, 'projectSocialProtection', 'project.undo.confirm.message'),
    );
  };

  const actions = [
    !!project && (
      project.isDeleted ? {
        doIt: openUndoConfirmDialog,
        icon: <UndoIcon />,
        tooltip: formatMessage(intl, 'projectSocialProtection', 'undoButtonTooltip'),
      } : {
        doIt: openDeleteConfirmDialog,
        icon: <DeleteIcon />,
        tooltip: formatMessage(intl, 'projectSocialProtection', 'deleteButtonTooltip'),
      }),
  ];

  if (projectUuid && !project) return <div>Loading...</div>;

  return rights.includes(RIGHT_BENEFIT_PLAN_UPDATE) && (
    <div className={classes.page}>
      {configurationError && <Typography color="error">
        {formatMessage(intl, 'projectSocialProtection', 'project.trainingFormConfig.error')}
      </Typography>}
      {!isSessionDateOrderValid(editedProject) && (
        <Typography color="error">
          {formatMessage(intl, 'projectSocialProtection', 'project.sessionDates.invalid')}
        </Typography>
      )}
      {showTargetBeneficiariesRangeError && (
        <Typography color="error">
          {formatMessageWithValues(
            intl,
            'projectSocialProtection',
            'project.targetBeneficiaries.outOfRange',
            {
              min: MIN_TARGET_BENEFICIARIES,
              max: maxTargetBeneficiaries,
            },
          )}
        </Typography>
      )}
      <Form
        module="projectSocialProtection"
        className={classes.form}
        title="project.pageTitle"
        openDirty
        project={project}
        projectSaving={submittingMutation}
        refreshProject={refreshProject}
        edited={editedProject}
        onEditedChanged={setEditedProject}
        back={back}
        reset={reset}
        mandatoryFieldsEmpty={isMandatoryFieldsEmpty}
        canSave={canSave}
        save={handleSave}
        saveButtonAlignment="right"
        HeadPanel={ProjectHeadPanel}
        trainingFormConfig={trainingFormConfig}
        Panels={[ProjectTabPanel]}
        onActiveTabChange={setActiveTab}
        activeTab={activeTab}
        rights={rights}
        actions={actions}
        readOnly={editedProject?.isDeleted || editedProject.projectType === 'TRAINING' && !trainingFormConfig}
        saveTooltip={
          formatMessage(intl, 'projectSocialProtection', 'project.saveButton.tooltip')
        }
      />
    </div>
  );
}

const mapStateToProps = (state, props) => ({
  rights: state.core?.user?.i_user?.rights ?? [],
  projectUuid: props.match.params.project_uuid,
  project: state.projectSocialProtection.project,
  confirmed: state.core.confirmed,
  submittingMutation: state.projectSocialProtection.submittingMutation,
  mutation: state.projectSocialProtection.mutation,
});

const mapDispatchToProps = (dispatch) => bindActionCreators(
  {
    fetchProject,
    updateProject,
    deleteProject,
    undoDeleteProject,
    coreAlert,
    coreConfirm,
    clearConfirm,
    journalize,
  },
  dispatch,
);

export default withModulesManager(
  injectIntl(
    withTheme(
      withStyles(styles)(
        connect(mapStateToProps, mapDispatchToProps)(ProjectPage),
      ),
    ),
  ),
);
