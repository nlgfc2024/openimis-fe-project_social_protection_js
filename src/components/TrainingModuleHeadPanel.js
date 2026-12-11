import { makeStyles } from '@material-ui/core/styles';
import React from 'react';
import {
  Button, Grid, IconButton, Table, TableBody, TableCell, TableHead, TableRow, Tooltip,
} from '@material-ui/core';
import ArrowUpward from '@material-ui/icons/ArrowUpward';
import ArrowDownward from '@material-ui/icons/ArrowDownward';
import DeleteIcon from '@material-ui/icons/Delete';
import { PublishedComponent, TextInput, useTranslations, useModulesManager } from '@openimis/fe-core';
import { MODULE_NAME, BENEFIT_PLAN_TYPE } from '../constants';
import { moveTopic, validMinimumAttendance } from '../util/trainingCatalogue';

const useStyles = makeStyles((theme) => ({
  root: { padding: theme.spacing(2) },
  field: { minWidth: 0, padding: theme.spacing(1) },
  topicsTable: {
    tableLayout: 'fixed',
    '& .MuiTableCell-root': { paddingLeft: theme.spacing(1), paddingRight: theme.spacing(1) },
  },
  orderColumn: { width: '10%' },
  codeColumn: { width: '18%', overflowWrap: 'anywhere' },
  actionsColumn: { width: '20%' },
  topicActions: { display: 'flex', flexWrap: 'wrap' },
}));

export default function TrainingModuleHeadPanel({ edited, onEditedChanged, readOnly }) {
  const manager = useModulesManager();
  const classes = useStyles();
  const { formatMessage: t } = useTranslations(MODULE_NAME, manager);
  const topics = edited.topics || [];
  const showTopicCodes = Boolean(edited.uuid);
  const change = (updates) => onEditedChanged({ ...edited, ...updates });
  const changeTopic = (index, updates) => change({
    topics: topics.map((topic, position) => (position === index ? { ...topic, ...updates } : topic)),
  });
  return (
    <Grid container className={classes.root}>
      <Grid item xs={12} md={4} className={classes.field}>
        <TextInput module={MODULE_NAME} label="trainingModules.name" required readOnly={readOnly}
          value={edited.name || ''} inputProps={{ maxLength: 255 }} onChange={(name) => change({ name })} />
      </Grid>
      <Grid item xs={12} md={2} className={classes.field}>
        <TextInput
          module={MODULE_NAME}
          label="trainingModules.minimumAttendance"
          required
          readOnly={readOnly}
          value={edited.minimumAttendancePercentage ?? ''}
          inputProps={{ inputMode: 'decimal' }}
          error={!readOnly && !validMinimumAttendance(edited.minimumAttendancePercentage)
            ? t('trainingModules.minimumAttendance.invalid') : null}
          onChange={(minimumAttendancePercentage) => change({ minimumAttendancePercentage })}
        />
      </Grid>
      <Grid item xs={12} md={6} className={classes.field}>
        <PublishedComponent pubRef="socialProtection.BenefitPlanPicker" multiple required withLabel
          type={BENEFIT_PLAN_TYPE.EVERY_TYPE} label={t('trainingModules.programmes')}
          readOnly={readOnly} value={edited.programmes || []}
          onChange={(programmes) => change({ programmes: programmes || [] })} />
      </Grid>
      <Grid item xs={12} className={classes.field}>
        <Table size="small" className={classes.topicsTable} aria-label={t('trainingModules.topics')}>
          <TableHead><TableRow>
            <TableCell className={classes.orderColumn}>{t('trainingModules.sequence')}</TableCell>
            {showTopicCodes && <TableCell className={classes.codeColumn}>{t('trainingModules.topicCode')}</TableCell>}
            <TableCell>{t('trainingModules.topicName')}</TableCell>
            <TableCell className={classes.actionsColumn}>{t('trainingModules.actions')}</TableCell>
          </TableRow></TableHead>
          <TableBody>{topics.map((topic, index) => (
            <TableRow key={topic.id || topic.key}>
              <TableCell>{index + 1}</TableCell>
              {showTopicCodes && <TableCell className={classes.codeColumn}>{topic.code || '—'}</TableCell>}
              <TableCell><TextInput required placeholder={t('trainingModules.topicNamePlaceholder')}
                readOnly={readOnly} value={topic.name || ''}
                inputProps={{ maxLength: 255, 'aria-label': t('trainingModules.topicName') }}
                onChange={(name) => changeTopic(index, { name })} /></TableCell>
              <TableCell className={classes.actionsColumn}>
                {!readOnly && <div className={classes.topicActions}>
                  <Tooltip title={t('trainingModules.moveUp')}><span><IconButton
                    size="small" aria-label={t('trainingModules.moveUp')} disabled={index === 0}
                    onClick={() => change({ topics: moveTopic(topics, index, -1) })}>
                    <ArrowUpward /></IconButton></span></Tooltip>
                  <Tooltip title={t('trainingModules.moveDown')}><span><IconButton
                    size="small" aria-label={t('trainingModules.moveDown')} disabled={index === topics.length - 1}
                    onClick={() => change({ topics: moveTopic(topics, index, 1) })}>
                    <ArrowDownward /></IconButton></span></Tooltip>
                  <Tooltip title={t('trainingModules.removeTopic')}><IconButton
                    size="small" aria-label={t('trainingModules.removeTopic')}
                    onClick={() => change({ topics: topics.filter((_, position) => position !== index) })}>
                    <DeleteIcon /></IconButton></Tooltip>
                </div>}
              </TableCell>
            </TableRow>
          ))}</TableBody>
        </Table>
        {!readOnly && <Button onClick={() => change({ topics: [...topics, {
          key: `${Date.now()}-${Math.random()}`, name: '',
        }] })}>{t('trainingModules.addTopic')}</Button>}
      </Grid>
    </Grid>
  );
}
