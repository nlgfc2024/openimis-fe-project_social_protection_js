import React from 'react';
import { TableCell, TableRow } from '@material-ui/core';
import { makeStyles, ThemeProvider, useTheme } from '@material-ui/core/styles';
import { MTableHeader } from 'material-table';

const groupRowHeight = (theme) => theme.spacing(3.5);
const sizingCellStyle = { height: 0, padding: 0, border: 0, fontSize: 0, lineHeight: 0 };

const useStyles = makeStyles((theme) => ({
  groupCell: {
    position: 'sticky',
    top: 0,
    zIndex: 11,
    height: groupRowHeight(theme),
    padding: 0,
    textAlign: 'left',
    backgroundColor: theme.palette.primary.light,
    color: theme.palette.getContrastText(theme.palette.primary.light),
  },
  groupLabel: {
    position: 'sticky',
    display: 'inline-block',
    padding: theme.spacing(0, 1),
    whiteSpace: 'nowrap',
  },
}));

const WorkLogHeaderContext = React.createContext(null);

// Keep Material Table's public header in charge of sorting and column layout.
const GroupedTableHead = React.forwardRef(function GroupedTableHead({ children, ...headProps }, ref) {
  const { columns, fixedLeftColumnCount, workingDaysLabel } = React.useContext(WorkLogHeaderContext);
  const theme = useTheme();
  const classes = useStyles();

  if (!React.isValidElement(children)) return <thead {...headProps} ref={ref}>{children}</thead>;

  const visibleColumns = columns.filter((column) => !column.hidden && !(column.tableData.groupOrder > -1))
    .sort((left, right) => left.tableData.columnOrder - right.tableData.columnOrder);
  const headerCells = React.Children.toArray(children.props.children);
  if (!visibleColumns.some((column) => column.dayKey) || headerCells.length !== visibleColumns.length) {
    return <thead {...headProps} ref={ref}>{children}</thead>;
  }

  const frozenColumnWidths = headerCells.slice(0, fixedLeftColumnCount).map(({ props }) => {
    const width = props.style?.width;
    return typeof width === 'number' ? `${width}px` : width;
  }).filter(Boolean);
  const labelOffset = frozenColumnWidths.length ? `calc(${frozenColumnWidths.join(' + ')})` : 0;

  const groups = [];
  visibleColumns.forEach((column) => {
    const workingDays = Boolean(column.dayKey);
    const previous = groups[groups.length - 1];
    if (previous?.workingDays === workingDays) previous.count += 1;
    else groups.push({ workingDays, count: 1, key: column.tableData.id });
  });

  return (
    <thead {...headProps} ref={ref}>
      {/* The fixed table layout takes column widths from its first row. */}
      <TableRow aria-hidden="true">
        {headerCells.map((cell) => {
          const { width, minWidth, maxWidth, boxSizing } = cell.props.style || {};
          return <TableCell key={cell.key} style={{ ...sizingCellStyle, width, minWidth, maxWidth, boxSizing }} />;
        })}
      </TableRow>
      <TableRow>
        {groups.map(({ workingDays, count, key }) => (
          <TableCell key={key} colSpan={count} scope={workingDays ? 'colgroup' : undefined}
            className={classes.groupCell}>
            {workingDays && <span className={classes.groupLabel} style={{ left: labelOffset }}>{workingDaysLabel}</span>}
          </TableCell>
        ))}
      </TableRow>
      {React.cloneElement(children, null, headerCells.map((cell) => React.cloneElement(cell, {
        style: { ...cell.props.style, top: groupRowHeight(theme) },
      })))}
    </thead>
  );
});

export default function WorkLogHeader({ fixedLeftColumnCount, workingDaysLabel, ...headerProps }) {
  const theme = useTheme();
  const headerTheme = React.useMemo(() => ({
    ...theme,
    props: {
      ...theme.props,
      MuiTableHead: { ...theme.props?.MuiTableHead, component: GroupedTableHead },
    },
  }), [theme]);

  return (
    <WorkLogHeaderContext.Provider value={{ columns: headerProps.columns, fixedLeftColumnCount, workingDaysLabel }}>
      <ThemeProvider theme={headerTheme}>
        <MTableHeader {...headerProps} />
      </ThemeProvider>
    </WorkLogHeaderContext.Provider>
  );
}
