import React from 'react';
import { TableCell, TableRow } from '@material-ui/core';
import { withStyles } from '@material-ui/core/styles';
import { MTableHeader, styles as materialTableHeaderStyles } from 'material-table/dist/components/m-table-header';

const groupRowHeight = (theme) => theme.spacing(3.5);
const sizingCellStyle = { height: 0, padding: 0, border: 0, fontSize: 0, lineHeight: 0 };

const styles = (theme) => ({
  ...materialTableHeaderStyles(theme),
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
});

class WorkLogHeader extends MTableHeader {
  render() {
    const head = super.render();
    const { classes, columns, fixedLeftColumnCount, theme, workingDaysLabel } = this.props;
    const visibleColumns = columns.filter((column) => !column.hidden && !(column.tableData.groupOrder > -1))
      .sort((left, right) => left.tableData.columnOrder - right.tableData.columnOrder);
    const headerCells = React.Children.toArray(head.props.children.props.children);
    if (!visibleColumns.some((column) => column.dayKey) || headerCells.length !== visibleColumns.length) return head;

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

    return React.cloneElement(head, null,
      // The fixed table layout takes column widths from its first row.
      <TableRow aria-hidden="true">
        {headerCells.map((cell) => {
          const { width, minWidth, maxWidth, boxSizing } = cell.props.style || {};
          return <TableCell key={cell.key} style={{ ...sizingCellStyle, width, minWidth, maxWidth, boxSizing }} />;
        })}
      </TableRow>,
      <TableRow>
        {groups.map(({ workingDays, count, key }) => (
          <TableCell key={key} colSpan={count} scope={workingDays ? 'colgroup' : undefined}
            className={classes.groupCell}>
            {workingDays && <span className={classes.groupLabel} style={{ left: labelOffset }}>{workingDaysLabel}</span>}
          </TableCell>
        ))}
      </TableRow>,
      React.cloneElement(head.props.children, null, headerCells.map((cell) => React.cloneElement(cell, {
        style: { ...cell.props.style, top: groupRowHeight(theme) },
      }))),
    );
  }
}

export default withStyles(styles, { withTheme: true })(WorkLogHeader);
