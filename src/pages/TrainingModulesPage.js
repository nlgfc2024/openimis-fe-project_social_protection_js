import { makeStyles } from '@material-ui/core/styles';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle,
  IconButton, Typography,
} from '@material-ui/core';
import AddIcon from '@material-ui/icons/Add';
import EditIcon from '@material-ui/icons/Edit';
import DeleteIcon from '@material-ui/icons/Delete';
import {
  Form, Searcher, decodeId, useModulesManager, useTranslations,
} from '@openimis/fe-core';
import {
  MODULE_NAME, DEFAULT_PAGE_SIZE, ROWS_PER_PAGE_OPTIONS,
  RIGHT_ACTIVITY_SEARCH, RIGHT_ACTIVITY_CREATE, RIGHT_ACTIVITY_UPDATE, RIGHT_ACTIVITY_DELETE,
} from '../constants';
import { isTrainingDeployment } from '../util/projectDeployment';
import TrainingModulesFilter from '../components/TrainingModulesFilter';
import TrainingModuleHeadPanel from '../components/TrainingModuleHeadPanel';
import { fetchTrainingModules, saveTrainingModule, deleteTrainingModule } from '../trainingCatalogueActions';
import {
  validTrainingModule, trainingModuleInput, trainingCatalogueError, DEFAULT_MINIMUM_ATTENDANCE_PERCENTAGE,
  formatPercentage,
} from '../util/trainingCatalogue';

const useStyles = makeStyles((theme) => ({
  page: { padding: theme.spacing(2) },
  dialogContent: { padding: theme.spacing(0.25) },
  formPaper: { margin: 0, boxShadow: 'none' },
  dialogActions: { padding: theme.spacing(0, 0.5) },
}));

export default function TrainingModulesPage() {
  const dispatch = useDispatch();
  const manager = useModulesManager();
  const classes = useStyles();
  const { formatMessage: t } = useTranslations(MODULE_NAME, manager);
  const rights = useSelector((state) => state.core?.user?.i_user?.rights || []);
  const [list, setList] = useState({ items: [], pageInfo: {}, loading: false, fetched: false, error: null });
  const [edited, setEdited] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveAttempt, setSaveAttempt] = useState(0);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const mounted = useRef(true);
  const canRead = isTrainingDeployment(manager) && rights.includes(RIGHT_ACTIVITY_SEARCH);
  const canEdit = edited?.uuid ? rights.includes(RIGHT_ACTIVITY_UPDATE) : rights.includes(RIGHT_ACTIVITY_CREATE);
  useEffect(() => () => { mounted.current = false; }, []);

  const fetch = useCallback(async (params) => {
    if (!canRead) return;
    const current = ++request.current;
    setList((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const response = await dispatch(fetchTrainingModules(params));
      if (!mounted.current || current !== request.current) return;
      const connection = response?.payload?.data?.trainingModule;
      if (!connection || response?.payload?.errors?.length) {
        throw new Error(trainingCatalogueError(response, t('trainingModules.loadError')));
      }
      setList({ items: connection.edges.map(({ node }) => node),
        pageInfo: { ...connection.pageInfo, totalCount: connection.totalCount },
        loading: false, fetched: true, error: null });
    } catch (failure) {
      if (mounted.current && current === request.current) setList((previous) => ({
        ...previous, loading: false, fetched: true, error: failure.message,
      }));
    }
  }, [dispatch, canRead]);

  const save = async () => {
    if (saving || !canEdit || !validTrainingModule(edited)) return;
    setSaving(true);
    setError('');
    try {
      const response = await dispatch(saveTrainingModule(edited.uuid, trainingModuleInput(edited, decodeId)));
      if (response?.status !== 2) {
        throw new Error(trainingCatalogueError(response, t('trainingModules.saveError')));
      }
      if (mounted.current) { setEdited(null); setRevision((previous) => previous + 1); }
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      if (mounted.current) { setSaving(false); setSaveAttempt((previous) => previous + 1); }
    }
  };

  const remove = async () => {
    if (saving || !deleting || !rights.includes(RIGHT_ACTIVITY_DELETE)) return;
    setSaving(true);
    setError('');
    try {
      const response = await dispatch(deleteTrainingModule(deleting.uuid));
      if (response?.status !== 2) {
        throw new Error(trainingCatalogueError(response, t('trainingModules.deleteError')));
      }
      if (mounted.current) { setDeleting(null); setRevision((previous) => previous + 1); }
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      if (mounted.current) setSaving(false);
    }
  };

  if (!canRead) return null;
  return (
    <div className={classes.page}>
      <Searcher key={revision} module={MODULE_NAME} FilterPane={TrainingModulesFilter}
        fetch={fetch} items={list.items} itemsPageInfo={list.pageInfo} fetchingItems={list.loading}
        fetchedItems={list.fetched} errorItems={list.error}
        tableTitle={t('trainingModules.title')} defaultFilters={{}} defaultOrderBy="name"
        defaultPageSize={DEFAULT_PAGE_SIZE} rowsPerPageOptions={ROWS_PER_PAGE_OPTIONS}
        headers={() => [
          'trainingModules.name', 'trainingModules.programmes', 'trainingModules.topicCount',
          'trainingModules.minimumAttendance', 'trainingModules.actions',
        ]}
        itemFormatters={() => [
          (module) => module.name,
          (module) => module.programmes.map((plan) => `${plan.code} ${plan.name}`).join(', '),
          (module) => module.topics.length,
          (module) => formatPercentage(module.minimumAttendancePercentage),
          (module) => <>
            {rights.includes(RIGHT_ACTIVITY_UPDATE) && <IconButton aria-label={t('trainingModules.edit')}
              onClick={() => {
                setError('');
                setEdited({
                  ...module,
                  minimumAttendancePercentage: formatPercentage(module.minimumAttendancePercentage),
                  topics: module.topics.map((topic) => ({ ...topic })),
                });
              }}>
              <EditIcon /></IconButton>}
            {rights.includes(RIGHT_ACTIVITY_DELETE) && <IconButton aria-label={t('trainingModules.delete')}
              onClick={() => { setError(''); setDeleting(module); }}><DeleteIcon /></IconButton>}
          </>,
        ]} sorts={() => [['name', true], null, null, null, null]} rowIdentifier={(module) => module.uuid}
        searcherActions={[{ label: t('trainingModules.create'), icon: <AddIcon />,
          authorized: rights.includes(RIGHT_ACTIVITY_CREATE), onClick: () => {
            setError(''); setEdited({
              name: '',
              minimumAttendancePercentage: DEFAULT_MINIMUM_ATTENDANCE_PERCENTAGE,
              programmes: [],
              topics: [{ key: 'initial', code: '', name: '' }],
            });
          } }]} enableActionButtons={false} enableHeaderActionButtons />

      <Dialog open={Boolean(edited)} maxWidth="lg" fullWidth onClose={() => !saving && setEdited(null)}>
        <DialogContent className={classes.dialogContent}>
          {error && <Typography color="error" role="alert">{error}</Typography>}
          {edited && <Form classes={{ paper: classes.formPaper }} module={MODULE_NAME} title={edited.uuid ? 'trainingModules.edit' : 'trainingModules.create'}
            openDirty edited={edited} edited_id={edited.uuid || 'new'} update={saveAttempt}
            onEditedChanged={setEdited} HeadPanel={TrainingModuleHeadPanel}
            readOnly={!canEdit || saving} canSave={() => !saving && canEdit && validTrainingModule(edited)}
            save={() => { save(); }} saveTooltip={t('trainingModules.save')} />}
        </DialogContent>
        <DialogActions className={classes.dialogActions}><Button disabled={saving} onClick={() => setEdited(null)}>{t('trainingModules.cancel')}</Button></DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleting)} onClose={() => !saving && setDeleting(null)}>
        <DialogTitle>{t('trainingModules.delete')}</DialogTitle>
        <DialogContent>
          <DialogContentText>{t('trainingModules.deleteConfirm')} {deleting?.name}</DialogContentText>
          {error && <Typography color="error" role="alert">{error}</Typography>}
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setDeleting(null)}>{t('trainingModules.cancel')}</Button>
          <Button disabled={saving} color="primary" onClick={remove}>{t('trainingModules.delete')}</Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
