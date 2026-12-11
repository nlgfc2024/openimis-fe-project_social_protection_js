import React, { useState, useEffect, useRef } from 'react';
import { injectIntl } from 'react-intl';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Button,
} from '@material-ui/core';
import CloseIcon from '@material-ui/icons/Close';
import { withStyles, withTheme } from '@material-ui/core/styles';
import { connect, useDispatch } from 'react-redux';
import { bindActionCreators } from 'redux';
import {
  formatMessage,
  formatMessageWithValues,
  useModulesManager,
  decodeId,
  coreAlert,
  journalize,
  waitForMutation,
} from '@openimis/fe-core';
import {
  fetchBeneficiaries,
  fetchGroupBeneficiaries,
  fetchProjectAssignmentConflicts,
  enrollProject,
  enrollGroupProject,
} from '../actions';
import {
  MODULE_NAME,
  DEFAULT_PAGE_SIZE,
} from '../constants';
import BeneficiaryTable from '../components/BeneficiaryTable';
import { REQUEST } from '../util/action-type';
import { ACTION_TYPE } from '../reducer';

const styles = () => ({
  dialogPaper: {
    width: 1200,
    maxWidth: 1500,
    maxHeight: 800,
  },
  closeButton: {
    padding: 6,
  },
  subtitle: {
    marginTop: -12,
    marginBottom: 12,
    fontSize: '1rem',
  },
  actionsContainer: {
    display: 'inline',
    paddingLeft: 10,
  },
  saveButton: {
    float: 'right',
    margin: '-2px 16px 5px',
  },
});

const convertFieldName = (field) => (
  // Handle nested objects (e.g., 'individual.firstName' -> 'individual_FirstName')
  (field || '').replace(/\.([a-z])/g, (_, char) => `_${char.toUpperCase()}`)
);

function ProjectEnrollmentDialog({
  intl,
  classes,
  open,
  onClose,
  project,
  enrolledBeneficiaries,
  isGroup,
  fetchBeneficiaries,
  fetchAssignmentConflicts,
  fetchingBeneficiaries,
  fetchingEnrolledBeneficiaries,
  enroll,
  coreAlert: showAlert,
  submittingMutation,
  mutation,
  journalize,
  waitForMutation: waitForMutationStatus,
}) {
  const prevSubmittingMutationRef = useRef();
  const modulesManager = useModulesManager();
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [pageData, setPageData] = useState([]);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [checkingAssignments, setCheckingAssignments] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState(null);
  const translate = (key) => formatMessage(intl, MODULE_NAME, key);
  const tableTitle = formatMessageWithValues(
    intl,
    MODULE_NAME,
    'projectBeneficiaries.activeSelected',
    { n: selectedIds.size },
  );
  const [filters, setFilters] = React.useState({});

  const showEnrollmentError = (message) => {
    const isAssignmentConflict = message?.includes('already attached to another project');
    setEnrollmentError({
      title: translate(isAssignmentConflict
        ? 'projectBeneficiaries.enrollmentConflict.title'
        : 'projectBeneficiaries.enrollmentError.title'),
      message: message || translate('projectBeneficiaries.enrollmentError.message'),
    });
  };

  const payloadField = isGroup ? 'groupBeneficiary' : 'beneficiary';

  const handleQueryChange = async ({
    page, pageSize: newPageSize, filters, search, orderBy, orderDirection,
  }) => {
    if (newPageSize !== pageSize) {
      setPageSize(newPageSize);
    }

    const offset = page * newPageSize;
    const gqlFilters = [
      `benefitPlan_Id: "${project.benefitPlan.id}"`,
      'isDeleted: false',
      'status: ACTIVE',
      `villageOrChildOf: ${decodeId(project.location.id)}`,
      `first: ${newPageSize}`,
      `offset: ${offset}`,
    ];

    if (search) {
      const sanitizedSearch = search.replace(/\\/g, '');
      gqlFilters.push(`search: "${sanitizedSearch}"`);
    }

    const customFilters = [];
    const locationFilters = [];

    filters?.forEach(({ column, value }) => {
      const { field, type } = column;

      if (!value || value === '' || value === 'all') return;

      // Handle jsonExt fields specially
      if (field && field.includes('jsonExt')) {
        const jsonExtField = field.replace('jsonExt.', '');

        switch (type) {
          case 'string':
            customFilters.push(`${jsonExtField}__icontains__string=\\"${value}\\"`);
            break;
          case 'boolean':
            customFilters.push(`${jsonExtField}__exact__boolean=${value}`);
            break;
          case 'integer':
          case 'numeric':
            if (typeof value === 'object') {
              if (value.value === undefined) break;

              const operator = value.operator || 'exact';
              customFilters.push(`${jsonExtField}__${operator}__${type}=${value.value}`);
            } else if (value !== undefined) {
              customFilters.push(`${jsonExtField}__exact__${type}=${value}`);
            }
            break;
          case 'date':
            customFilters.push(
              `${jsonExtField}__gte__date=\\"${new Date(value).toISOString().substring(0, 10)}\\"`,
            );
            break;
          default:
            customFilters.push(`${jsonExtField}__icontains__string=\\"${value}\\"`);
        }
      } else {
        const gqlField = convertFieldName(field);
        // Non-jsonExt fields
        switch (type) {
          case 'boolean':
            gqlFilters.push(`${gqlField}: ${value}`);
            break;
          case 'date':
            gqlFilters.push(
              `${gqlField}_Gte: "${new Date(value).toISOString().substring(0, 10)}"`,
            );
            break;
          case 'location':
            if (column.level !== undefined && value) {
              locationFilters.push(`${column.level}:${value}`);
            }
            break;
          default:
            if (field) {
              const operator = field.includes('dob') ? '' : '_Icontains';
              gqlFilters.push(`${gqlField}${operator}: "${value}"`);
            }
        }
      }
    });

    // Combine multiple location filters into a single filter parameter
    if (locationFilters.length > 0) {
      gqlFilters.push(`location: "${locationFilters.join(',')}"`);
    }

    // Add collected custom filters to gqlFilters if any exist
    if (customFilters.length > 0) {
      gqlFilters.push(`customFilters: [${customFilters.map((f) => `"${f}"`).join(',')}]`);
    }

    if (orderBy) {
      const prefix = orderDirection === 'desc' ? '-' : '';
      gqlFilters.push(`orderBy: ["${prefix}${convertFieldName(orderBy.field)}"]`);
    }

    setCheckingAssignments(true);
    const response = await fetchBeneficiaries(modulesManager, gqlFilters);
    const payload = response?.payload?.data?.[payloadField] || {};
    const candidateRows = (payload.edges || []).map(({ node }) => {
      const decodedId = decodeId(node.id);
      return {
        ...node,
        id: decodedId,
        jsonExt: typeof node.jsonExt === 'string' ? JSON.parse(node.jsonExt) : node.jsonExt,
        tableData: {
          ...node.tableData,
          checked: selectedIds.has(decodedId),
        },
      };
    });

    const conflictsResponse = candidateRows.length
      ? await fetchAssignmentConflicts({
        projectId: project.id,
        beneficiaryIds: candidateRows.map((row) => row.id),
        isGroup: Boolean(isGroup),
      })
      : null;
    const conflicts = conflictsResponse?.payload?.data?.projectAssignmentConflicts;
    if (response?.error || !response?.payload?.data?.[payloadField]
      || (candidateRows.length && !Array.isArray(conflicts))) {
      showEnrollmentError(translate('projectBeneficiaries.checkAssignmentsError'));
      setPageData([]);
      return { data: [], page, newPageSize, totalCount: 0 };
    }
    setCheckingAssignments(false);
    const conflictsByBeneficiaryId = new Map((conflicts || []).map((conflict) => [
      conflict.beneficiaryId,
      conflict.projectName,
    ]));
    // A concurrent assignment can make a previously selected row unavailable
    // while this dialog is open. Never submit it from stale local state.
    if (conflictsByBeneficiaryId.size) {
      setSelectedIds((previousIds) => new Set(
        [...previousIds].filter((id) => !conflictsByBeneficiaryId.has(id)),
      ));
    }
    const rows = candidateRows.map((row) => {
      const hasAssignmentConflict = conflictsByBeneficiaryId.has(row.id);
      return {
        ...row,
        assignmentConflict: hasAssignmentConflict,
        assignmentConflictProjectName: conflictsByBeneficiaryId.get(row.id),
        tableData: {
          ...row.tableData,
          checked: !hasAssignmentConflict && row.tableData.checked,
          disabled: hasAssignmentConflict,
        },
      };
    });

    setPageData(rows);

    // retain filter state to pass back to BeneficiaryTable
    const appliedFilters = {};
    filters.forEach((f) => {
      appliedFilters[f.column.title] = f.value;
    });
    setFilters(appliedFilters);

    return {
      data: rows,
      page,
      newPageSize,
      totalCount: payload.totalCount || 0,
    };
  };

  const onSelectionChange = (selectedRows) => {
    // Create a new Set to avoid direct state mutation
    const selectedIdsCopy = new Set(selectedIds);

    const currentPageIds = new Set(pageData.map((row) => row.id));
    const newlySelectedIds = new Set(selectedRows
      .filter((row) => !row.assignmentConflict)
      .map((row) => row.id));

    // remove deselected
    currentPageIds.forEach((id) => {
      if (!newlySelectedIds.has(id) && selectedIdsCopy.has(id)) {
        selectedIdsCopy.delete(id);
      }
    });

    // Add all newly selected rows
    newlySelectedIds.forEach((id) => {
      selectedIdsCopy.add(id);
    });

    setSelectedIds(selectedIdsCopy);

    const updatedPageData = pageData.map((row) => ({
      ...row,
      tableData: {
        ...row.tableData,
        checked: selectedIdsCopy.has(row.id),
      },
    }));

    setPageData(updatedPageData);
  };

  const onSave = async () => {
    const targetBeneficiaries = Number(project?.targetBeneficiaries || 0);
    const assignedCount = Number(project?.assignedBeneficiariesCount || 0);
    const alreadyEnrolledOfThisType = enrolledBeneficiaries?.length ?? 0;
    const otherTypeAssigned = Math.max(0, assignedCount - alreadyEnrolledOfThisType);
    const selectedCount = selectedIds.size;
    const projectedTotal = otherTypeAssigned + selectedCount;

    if (targetBeneficiaries > 0 && projectedTotal > targetBeneficiaries) {
      showAlert(
        translate('projectBeneficiaries.target.validation.title'),
        formatMessageWithValues(
          intl,
          MODULE_NAME,
          'projectBeneficiaries.target.validation.message',
          {
            selected: selectedCount,
            assigned: otherTypeAssigned,
            total: projectedTotal,
            target: targetBeneficiaries,
          },
        ),
      );
      return;
    }

    const response = await enroll(
      {
        projectId: project.id,
        ids: Array.from(selectedIds),
      },
      formatMessageWithValues(
        intl,
        MODULE_NAME,
        'project.enroll.mutationLabel',
        { name: project.name, n: selectedIds.size },
      ),
    );

    const errors = response?.payload?.errors || response?.payload?.response?.errors;
    if (response?.error || errors?.length) {
      showEnrollmentError(errors?.map((error) => error.message).join('; '));
      return;
    }

    const mutationResult = response?.payload?.data?.[
      isGroup ? 'enrollGroupProject' : 'enrollProject'
    ];
    if (!mutationResult?.clientMutationId) {
      showEnrollmentError();
      return;
    }

    const result = await waitForMutationStatus(mutationResult.clientMutationId);
    if (result?.status === 2) {
      onClose();
      return;
    }

    const errorMessages = Array.isArray(result?.error)
      ? result.error.map((error) => error.detail || error.message).filter(Boolean)
      : [];
    showEnrollmentError(errorMessages.join('; '));
  };

  const dispatch = useDispatch();
  const actionType = isGroup
    ? ACTION_TYPE.SEARCH_PROJECT_GROUP_BENEFICIARIES
    : ACTION_TYPE.SEARCH_PROJECT_BENEFICIARIES;

  useEffect(() => {
    if (prevSubmittingMutationRef.current && !submittingMutation) {
      if (mutation?.id) {
        journalize(mutation);
      }
    }
    if (mutation?.id && mutation?.clientMutationId) {
      dispatch({
        type: REQUEST(actionType),
        meta: {
          fetchAllForProjectId: project.id,
          modulesManager,
        },
      });
    }
  }, [submittingMutation]);

  useEffect(() => {
    prevSubmittingMutationRef.current = submittingMutation;
  });

  useEffect(() => {
    const enrolledIds = new Set((enrolledBeneficiaries || []).map((b) => b.id));
    setSelectedIds(enrolledIds);

    // Update current page data if it exists
    if (pageData.length) {
      const updatedData = pageData.map((row) => ({
        ...row,
        tableData: {
          ...row.tableData,
          checked: !row.assignmentConflict && enrolledIds.has(row.id),
        },
      }));
      setPageData(updatedData);
    }
  }, [enrolledBeneficiaries]);

  useEffect(() => {
    if (!open) setEnrollmentError(null);
  }, [open]);

  return (
    <>
      <Dialog open={open} onClose={onClose} classes={{ paper: classes.dialogPaper }}>
        <DialogTitle style={{ paddingBottom: 0 }}>
          {translate('projectBeneficiaries.dialogTitle')}
          <div style={{ float: 'right' }}>
            <IconButton
              aria-label="close"
              onClick={onClose}
              className={classes.closeButton}
            >
              <CloseIcon />
            </IconButton>
          </div>
        </DialogTitle>
        <DialogContent>
          <div className={classes.subtitle}>
            {translate('projectBeneficiaries.dialogSubtitle')}
          </div>

          <BeneficiaryTable
            onQueryChange={handleQueryChange}
            fetchingBeneficiaries={fetchingBeneficiaries}
            onSelectionChange={onSelectionChange}
            tableTitle={tableTitle}
            isGroup={isGroup}
            appliedFilters={filters}
            appliedPageSize={pageSize}
            isSelectionDisabled={(row) => row.assignmentConflict}
            selectionDisabledTitle={(row) => (row.assignmentConflictProjectName
              ? formatMessageWithValues(
                intl,
                MODULE_NAME,
                'projectBeneficiaries.alreadyAssignedToProject',
                { project: row.assignmentConflictProjectName },
              )
              : translate(project.projectType === 'TRAINING'
                ? 'projectBeneficiaries.assignedToConflictingTraining'
                : 'projectBeneficiaries.alreadyAssigned'))}
          />
        </DialogContent>

        <DialogActions className={classes.actionsContainer}>
          <Button
            onClick={onSave}
            variant="contained"
            color="primary"
            autoFocus
            className={classes.saveButton}
            disabled={fetchingEnrolledBeneficiaries || fetchingBeneficiaries
              || checkingAssignments || submittingMutation}
          >
            {translate('projectBeneficiaries.save')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(enrollmentError)}
        onClose={() => setEnrollmentError(null)}
        aria-labelledby="project-enrollment-error-title"
      >
        <DialogTitle id="project-enrollment-error-title">
          {enrollmentError?.title}
        </DialogTitle>
        <DialogContent>{enrollmentError?.message}</DialogContent>
        <DialogActions>
          <Button
            onClick={() => setEnrollmentError(null)}
            color="primary"
            autoFocus
          >
            {translate('projectBeneficiaries.enrollmentError.close')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

const mapStateToPropsBeneficiary = (state) => ({
  fetchingBeneficiaries: state.projectSocialProtection.fetchingProjectEligibleBeneficiaries,
  submittingMutation: state.projectSocialProtection.submittingMutation,
  mutation: state.projectSocialProtection.mutation,
});

const mapDispatchToPropsBeneficiary = (dispatch) => bindActionCreators({
  fetchBeneficiaries,
  fetchAssignmentConflicts: fetchProjectAssignmentConflicts,
  enroll: enrollProject,
  coreAlert,
  journalize,
  waitForMutation,
}, dispatch);

const mapStateToPropsGroupBeneficiary = (state) => ({
  fetchingBeneficiaries: state.projectSocialProtection.fetchingProjectEligibleGroupBeneficiaries,
  submittingMutation: state.projectSocialProtection.submittingMutation,
  mutation: state.projectSocialProtection.mutation,
});

const mapDispatchToPropsGroupBeneficiary = (dispatch) => bindActionCreators({
  fetchBeneficiaries: fetchGroupBeneficiaries,
  fetchAssignmentConflicts: fetchProjectAssignmentConflicts,
  enroll: enrollGroupProject,
  coreAlert,
  journalize,
  waitForMutation,
}, dispatch);

export const ProjectBeneficiariyEnrollmentDialog = injectIntl(
  withTheme(
    withStyles(styles)(
      connect(
        mapStateToPropsBeneficiary,
        mapDispatchToPropsBeneficiary,
      )(ProjectEnrollmentDialog),
    ),
  ),
);

export const ProjectGroupBeneficiaryEnrollmentDialog = injectIntl(
  withTheme(
    withStyles(styles)(
      connect(
        mapStateToPropsGroupBeneficiary,
        mapDispatchToPropsGroupBeneficiary,
      )(ProjectEnrollmentDialog),
    ),
  ),
);
