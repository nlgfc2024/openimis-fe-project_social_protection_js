import React, { useState, useEffect, useRef } from 'react';
import { injectIntl } from 'react-intl';
import {
  formatMessage,
  formatMessageWithValues,
  Searcher,
  withModulesManager,
  useModulesManager,
  useHistory,
  coreConfirm,
  clearConfirm,
  journalize,
  downloadExport,
  PublishedComponent,
  decodeId,
} from '@openimis/fe-core';
import {
  Button,
  Dialog,
  DialogActions,
  DialogTitle,
  DialogContent,
  DialogContentText,
  IconButton,
  Tooltip,
} from '@material-ui/core';
import AddIcon from '@material-ui/icons/Add';
import EditIcon from '@material-ui/icons/Edit';
import DeleteIcon from '@material-ui/icons/Delete';
import UndoIcon from '@material-ui/icons/Undo';
import { bindActionCreators } from 'redux';
import { connect } from 'react-redux';
import {
  MODULE_NAME,
  DEFAULT_PAGE_SIZE,
  ROWS_PER_PAGE_OPTIONS,
  RIGHT_PROJECT_CREATE,
  RIGHT_PROJECT_UPDATE,
  RIGHT_PROJECT_DELETE,
  BENEFIT_PLAN_TYPE,
  getLocationLevels,
  showsMicroCatchments,
} from '../constants';
import {
  fetchBenefitPlanProjects,
  downloadProjects,
  deleteProject,
  undoDeleteProject,
  clearProjectExport,
} from '../actions';
import ProjectFilter from './BenefitPlanProjectsFilter';
import ExportWithFiltersDialog from './ExportWithFiltersDialog';
import { locationFormatter } from '../util/searcher-utils';

function BenefitPlanProjectsSearcher({
  intl,
  fetchBenefitPlanProjects,
  downloadProjects,
  deleteProject,
  undoDeleteProject,
  clearProjectExport,
  fetchingProjects,
  fetchedProjects,
  errorProjects,
  projects,
  projectsPageInfo,
  projectsTotalCount,
  benefitPlanId,
  benefitPlanName,
  rights,
  standalone = false,
  confirmed,
  coreConfirm,
  clearConfirm,
  journalize,
  submittingMutation,
  mutation,
  projectExport,
  errorProjectExport,
}) {
  const history = useHistory();
  const modulesManager = useModulesManager();
  const fetch = (params) => fetchBenefitPlanProjects(modulesManager, params);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [projectToUndo, setProjectToUndo] = useState(null);
  const [deletedProjectUuids, setDeletedProjectUuids] = useState([]);
  const [undoProjectUuids, setUndoProjectUuids] = useState([]);
  const prevSubmittingMutationRef = useRef();
  const [programDialogOpen, setProgramDialogOpen] = useState(false);
  const [selectedBenefitPlan, setSelectedBenefitPlan] = useState(null);

  const openDeleteProjectConfirmDialog = () => coreConfirm(
    formatMessageWithValues(intl, MODULE_NAME, 'project.delete.confirm.title', {
      name: projectToDelete.name,
    }),
    formatMessage(intl, MODULE_NAME, 'project.delete.confirm.message'),
  );

  const openUndoProjectConfirmDialog = () => coreConfirm(
    formatMessageWithValues(intl, MODULE_NAME, 'project.undo.confirm.title', {
      name: projectToUndo.name,
    }),
    formatMessage(intl, MODULE_NAME, 'project.undo.confirm.message'),
  );

  // Absolute base for a project route nested under its benefit plan, e.g.
  // /benefitPlans/benefitPlan/<benefitPlanId>/project — built from route refs so it
  // is independent of the current URL (relative pushes broke after visiting a project).
  const projectRouteBase = (project = null, selectedPlan = null) => {
    const effectiveBenefitPlanId = benefitPlanId
      || selectedPlan?.id
      || project?.benefitPlan?.id;
  
    return `/${modulesManager.getRef('socialProtection.route.benefitPlan')}`
      + `/${effectiveBenefitPlanId}`
      + `/${modulesManager.getRef('projectSocialProtection.route.project')}`;
  };

  const onDelete = (project) => setProjectToDelete(project);
  const onUndo = (project) => setProjectToUndo(project);

  const defaultFilters = () => ({
    isDeleted: {
      value: false,
      filter: 'isDeleted: false',
    },
    ...(benefitPlanId && {
      benefitPlan_Id: {
        value: benefitPlanId,
        filter: `benefitPlan_Id: "${benefitPlanId}"`,
      },
    }),
  });

  const [activeFilters, setActiveFilters] = useState(defaultFilters());
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const openProject = (project) => rights.includes(RIGHT_PROJECT_UPDATE)
    && history.push(`${projectRouteBase(project)}/${project?.id}`);

  useEffect(() => projectToDelete && openDeleteProjectConfirmDialog(), [projectToDelete]);
  useEffect(() => projectToUndo && openUndoProjectConfirmDialog(), [projectToUndo]);

  useEffect(() => {
    if (projectToDelete && confirmed) {
      deleteProject(
        projectToDelete,
        formatMessageWithValues(intl, MODULE_NAME, 'project.delete.mutationLabel', {
          name: projectToDelete?.name,
        }),
      );
      setDeletedProjectUuids([...deletedProjectUuids, projectToDelete.id]);
    }
    if (projectToUndo && confirmed) {
      undoDeleteProject(
        projectToUndo,
        formatMessageWithValues(intl, MODULE_NAME, 'project.undo.mutationLabel', {
          name: projectToUndo?.name,
        }),
      );
      setUndoProjectUuids([...undoProjectUuids, projectToUndo.id]);
    }
    if (projectToDelete && confirmed !== null) {
      setProjectToDelete(null);
    }
    if (projectToUndo && confirmed !== null) {
      setProjectToUndo(null);
    }
    return () => confirmed && clearConfirm(false);
  }, [confirmed]);

  useEffect(() => {
    if (prevSubmittingMutationRef.current && !submittingMutation) {
      journalize(mutation);
    }
  }, [submittingMutation]);

  useEffect(() => {
    prevSubmittingMutationRef.current = submittingMutation;
  });

  const [failedExport, setFailedExport] = useState(false);

  useEffect(() => {
    if (errorProjectExport) {
      setFailedExport(true);
    }
  }, [errorProjectExport]);

  useEffect(() => {
    if (projectExport) {
      downloadExport(
        projectExport,
        `${formatMessage(intl, MODULE_NAME, 'export.filename.projects')}.csv`,
      )();
      clearProjectExport();
      setFailedExport(false);
    }
  }, [projectExport]);

  const openExportDialog = () => setExportDialogOpen(true);
  const closeExportDialog = () => setExportDialogOpen(false);
  const exportWithFilters = (dialogFilters, selectedFields) => {
    const filterParams = Object.keys(dialogFilters)
      .filter((f) => !!dialogFilters[f]?.filter)
      .map((f) => dialogFilters[f].filter);
    const parameters = [...filterParams];
    parameters.push('fileFormat: "csv"');
    parameters.push(`fields: ${JSON.stringify(selectedFields)}`);
    parameters.push(`fieldsColumns: "${JSON.stringify(exportFieldsColumns).replace(/\"/g, '\\\"')}"`);
    downloadProjects(parameters);
    closeExportDialog();
  };

  const microCatchments = showsMicroCatchments(modulesManager);
  // Micro-catchment and hotspot columns only where the programme uses them; each column list below follows this
  const ifMicroCatchments = (...items) => (microCatchments ? items : []);
  // A third location level (e.g. UMEP's Ward) adds a column after the TA one
  const ifThirdLevel = (...items) => (getLocationLevels(modulesManager) > 2 ? items : []);

  const headers = () => {
    const baseHeaders = [
      'location.locationType.0',
      ...ifMicroCatchments('project.microCatchment'),
      'project.code',
      'project.name',
      'project.status',
      'project.targetBeneficiaries',
      'project.assignedBeneficiariesCount',
      'project.activity',
      'project.workingDays',
      ...ifMicroCatchments('project.hotspot'),
      ...(standalone ? ['project.benefitPlan'] : []),
      'location.locationType.1',
      ...ifThirdLevel('location.locationType.2'),
    ];

    if (rights.includes(RIGHT_PROJECT_UPDATE)) {
      baseHeaders.push('emptyLabel');
    }
    if (rights.includes(RIGHT_PROJECT_DELETE)) {
      baseHeaders.push('emptyLabel');
    }

    return baseHeaders;
  };

  const exportFields = [
    'code',
    'name',
    'status',
    'activity.name',
    'targetBeneficiaries',
    'assignedBeneficiariesCount',
    'workingDays',
    ...ifThirdLevel('location.parent.parent.name'),
    'location.parent.name',
    'location.name',
    ...ifMicroCatchments('microCatchment.name', 'hotspot.name'),
  ];

  const exportFieldsColumns = {
    code: formatMessage(intl, MODULE_NAME, 'project.code'),
    name: formatMessage(intl, MODULE_NAME, 'project.name'),
    status: formatMessage(intl, MODULE_NAME, 'project.status'),
    activity__name: formatMessage(intl, MODULE_NAME, 'project.activity'),
    target_beneficiaries: formatMessage(intl, MODULE_NAME, 'project.targetBeneficiaries'),
    assigned_beneficiaries_count: formatMessage(intl, MODULE_NAME, 'project.assignedBeneficiariesCount'),
    working_days: formatMessage(intl, MODULE_NAME, 'project.workingDays'),
    // A project sits at the TA, or at the third level when there is one
    ...(getLocationLevels(modulesManager) > 2 ? {
      location__parent__parent__name: formatMessage(intl, MODULE_NAME, 'location.locationType.0'),
      location__parent__name: formatMessage(intl, MODULE_NAME, 'location.locationType.1'),
      location__name: formatMessage(intl, MODULE_NAME, 'location.locationType.2'),
    } : {
      location__parent__name: formatMessage(intl, MODULE_NAME, 'location.locationType.0'),
      location__name: formatMessage(intl, MODULE_NAME, 'location.locationType.1'),
    }),
    ...(microCatchments ? {
      micro_catchment__name: formatMessage(intl, MODULE_NAME, 'project.microCatchment'),
      hotspot__name: formatMessage(intl, MODULE_NAME, 'project.hotspot'),
    } : {}),
  };

  const itemFormatters = () => {
    const baseFormatters = [
      (project) => locationFormatter(project?.location)[0] ?? '',
      ...ifMicroCatchments((project) => project.microCatchment?.name ?? ''),
      (project) => project.code ?? '',
      (project) => project.name,
      (project) => formatMessage(intl, MODULE_NAME, `project.statusPicker.${project.status}`),
      (project) => project.targetBeneficiaries,
      (project) => project.assignedBeneficiariesCount ?? 0,
      (project) => project.activity?.name ?? '',
      (project) => project.workingDays,
      ...ifMicroCatchments((project) => project.hotspot?.name ?? ''),
      ...(standalone
        ? [(project) => project.benefitPlan?.name ?? '']
        : []),
      (project) => locationFormatter(project?.location)[1] ?? '',
      ...ifThirdLevel((project) => locationFormatter(project?.location)[2] ?? ''),
    ];

    const formatters = [...baseFormatters];

    if (rights.includes(RIGHT_PROJECT_UPDATE)) {
      formatters.push((project) => (
        <Tooltip title={formatMessage(intl, MODULE_NAME, 'editButtonTooltip')}>
          <IconButton
            onClick={() => openProject(project)}
            disabled={deletedProjectUuids.includes(project.id)}
          >
            <EditIcon />
          </IconButton>
        </Tooltip>
      ));
    }
    if (rights.includes(RIGHT_PROJECT_DELETE)) {
      formatters.push((project) => (!project?.isDeleted ? (
        <Tooltip title={formatMessage(intl, MODULE_NAME, 'deleteButtonTooltip')}>
          <IconButton
            onClick={() => onDelete(project)}
            disabled={deletedProjectUuids.includes(project.id)}
          >
            <DeleteIcon />
          </IconButton>
        </Tooltip>
      ) : (
        <Tooltip title={formatMessage(intl, MODULE_NAME, 'undoButtonTooltip')}>
          <IconButton
            onClick={() => onUndo(project)}
            disabled={undoProjectUuids.includes(project.id)}
          >
            <UndoIcon />
          </IconButton>
        </Tooltip>
      )));
    }

    return formatters;
  };

  const rowIdentifier = (project) => project.id;

  const sorts = () => [
    ['location', true],
    ...ifMicroCatchments(['microCatchment', true]),
    ['code', true],
    ['name', true],
    ['status', true],
    ['targetBeneficiaries', true],
    null,
    ['activity', true],
    ['workingDays', true],
    ...ifMicroCatchments(['hotspot', true]),
    ...(standalone ? [['benefitPlan__name', true]] : []),
    ['location', true],
    ...ifThirdLevel(null),
  ];

  const benefitPlanProjectsFilter = (props) => (
    <ProjectFilter
      intl={props.intl}
      classes={props.classes}
      filters={props.filters}
      onChangeFilters={props.onChangeFilters}
      standalone={standalone}
    />
  );

  const navigateToCreate = (plan) => {
    history.push({
      pathname: `${projectRouteBase(null, plan)}/create`,
      state: {
        benefitPlanId: plan.id,
        benefitPlanName: plan.name,
      },
    });
  };
  
  const onAdd = () => {
    if (benefitPlanId) {
      navigateToCreate({
        id: benefitPlanId,
        name: benefitPlanName,
      });
      return;
    }
  
    setSelectedBenefitPlan(null);
    setProgramDialogOpen(true);
  };
  
  const confirmProgramSelection = () => {
    if (!selectedBenefitPlan?.id) return;
    setProgramDialogOpen(false);
    navigateToCreate({
      ...selectedBenefitPlan,
      id: decodeId(selectedBenefitPlan.id),
    });
  };

  const onFiltersApplied = (appliedFilters) => {
    setActiveFilters(appliedFilters);
    setDeletedProjectUuids([]);
    setUndoProjectUuids([]);
  };

  const searcherActions = [
    {
      label: formatMessage(intl, MODULE_NAME, 'projects.searcherAddAction'),
      icon: <AddIcon />,
      authorized: rights.includes(RIGHT_PROJECT_CREATE),
      onClick: onAdd,
    },
  ];

  const isDeletedFilterActive = !!activeFilters?.isDeleted?.value;
  const items = projects.filter((p) => (
    isDeletedFilterActive ? !undoProjectUuids.includes(p.id) : !deletedProjectUuids.includes(p.id)
  ));

  return (
    <div>
      <Searcher
        module={MODULE_NAME}
        FilterPane={benefitPlanProjectsFilter}
        fetch={fetch}
        items={items}
        itemsPageInfo={projectsPageInfo}
        fetchingItems={fetchingProjects}
        fetchedItems={fetchedProjects}
        errorItems={errorProjects}
        tableTitle={formatMessageWithValues(intl, MODULE_NAME, 'projects.searcherResultsTitle', {
          projectsTotalCount,
        })}
        headers={headers}
        itemFormatters={itemFormatters}
        sorts={sorts}
        rowsPerPageOptions={ROWS_PER_PAGE_OPTIONS}
        defaultPageSize={DEFAULT_PAGE_SIZE}
        defaultOrderBy="-name"
        rowIdentifier={rowIdentifier}
        defaultFilters={defaultFilters()}
        searcherActions={searcherActions}
        enableActionButtons
        enableHeaderActionButtons
        searcherActionsPosition="header-right"
        compactLayout
        exportable
        exportFields={exportFields}
        exportFieldsColumns={exportFieldsColumns}
        exportFieldLabel={formatMessage(intl, MODULE_NAME, 'export.label')}
        exportFetch={openExportDialog}
        onDoubleClick={openProject}
        onFiltersApplied={onFiltersApplied}
      />
  
      <ExportWithFiltersDialog
        open={exportDialogOpen}
        onClose={closeExportDialog}
        onConfirm={exportWithFilters}
        intl={intl}
        filters={activeFilters}
        exportFields={exportFields}
        exportFieldsColumns={exportFieldsColumns}
        module={MODULE_NAME}
      />
  
      <Dialog
        open={programDialogOpen}
        onClose={() => setProgramDialogOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {formatMessage(intl, MODULE_NAME, 'projects.selectProgram.title')}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {formatMessage(intl, MODULE_NAME, 'projects.selectProgram.message')}
          </DialogContentText>
          <PublishedComponent
            pubRef="socialProtection.BenefitPlanPicker"
            type={BENEFIT_PLAN_TYPE.EVERY_TYPE}
            withNull
            required
            value={selectedBenefitPlan}
            onChange={setSelectedBenefitPlan}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setProgramDialogOpen(false)}>
            {formatMessage(intl, MODULE_NAME, 'cancel')}
          </Button>
          <Button
            color="primary"
            variant="contained"
            disabled={!selectedBenefitPlan?.id}
            onClick={confirmProgramSelection}
          >
            {formatMessage(intl, MODULE_NAME, 'continue')}
          </Button>
        </DialogActions>
      </Dialog>
  
      {failedExport && (
        <Dialog open={failedExport} fullWidth maxWidth="sm">
          <DialogTitle>
            {formatMessage(intl, MODULE_NAME, 'export.error.title')}
          </DialogTitle>
          <DialogContent>
            <strong>
              {formatMessage(intl, MODULE_NAME, 'export.error.code', {
                code: errorProjectExport?.code,
              })}
            </strong>
          </DialogContent>
          <DialogActions>
            <Button
              onClick={() => setFailedExport(false)}
              color="primary"
              variant="contained"
            >
              {formatMessage(intl, MODULE_NAME, 'ok')}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </div>
  );
}

const mapStateToProps = (state) => ({
  fetchingProjects: state.projectSocialProtection.fetchingProjects,
  fetchedProjects: state.projectSocialProtection.fetchedProjects,
  errorProjects: state.projectSocialProtection.errorProjects,
  projects: state.projectSocialProtection.projects,
  projectsPageInfo: state.projectSocialProtection.projectsPageInfo,
  projectsTotalCount: state.projectSocialProtection.projectsTotalCount,
  confirmed: state.core.confirmed,
  submittingMutation: state.projectSocialProtection.submittingMutation,
  mutation: state.projectSocialProtection.mutation,
  projectExport: state.projectSocialProtection.projectExport,
  errorProjectExport: state.projectSocialProtection.errorProjectExport,
});

const mapDispatchToProps = (dispatch) => bindActionCreators({
  fetchBenefitPlanProjects,
  downloadProjects,
  deleteProject,
  undoDeleteProject,
  clearProjectExport,
  coreConfirm,
  clearConfirm,
  journalize,
}, dispatch);

const ConnectedBenefitPlanProjectsSearcher = withModulesManager(
  injectIntl(connect(mapStateToProps, mapDispatchToProps)(BenefitPlanProjectsSearcher)),
);
export default ConnectedBenefitPlanProjectsSearcher;
