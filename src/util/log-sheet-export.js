import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import malawiCoatOfArms from '../assets/malawi-coat-of-arms.png';
import { beneficiaryIdentifiers, firstValue } from './beneficiary-identifiers';
import { locationFormatter } from './searcher-utils';

const PAGE = {
  width: 297, height: 210, left: 6, right: 6, top: 6, bottom: 8,
};
const TABLE_START_Y = 48;
const DAY_COLUMN_MIN_WIDTH = 5;
const TOPIC_COLUMN_MIN_WIDTH = 4.5;
const TOPIC_KEY_START_Y = 55;
const TABLE_FONT_SIZE = 9;
const WORK_BODY_FONT_SIZE = 5.7;
const WORK_HEAD_FONT_SIZE = 5.3;

const WORK_COLUMNS = [
  { key: 'number', translationKey: 'projectBeneficiaries.logSheetPdf.number', minWidth: 5, maxWidth: 5 },
  {
    key: 'beneficiary',
    translationKey: 'projectBeneficiaries.logSheetPdf.beneficiary',
    minWidth: 17,
    maxWidth: 30,
    wrap: true,
  },
  { key: 'nationalId', translationKey: 'projectBeneficiaries.nationalId', minWidth: 10, maxWidth: 18, fitText: true },
  {
    key: 'sex',
    translationKey: 'projectBeneficiaries.logSheetPdf.sex',
    minWidth: 5,
    maxWidth: 5,
    fitText: true,
  },
  { key: 'ta', translationKey: 'location.locationType.1', minWidth: 10, maxWidth: 16, wrap: true },
  { key: 'gvh', translationKey: 'location.locationType.2', minWidth: 13, maxWidth: 24, wrap: true },
  { key: 'village', translationKey: 'location.locationType.3', minWidth: 12, maxWidth: 22, wrap: true },
  {
    key: 'phoneAccount',
    translationKey: 'projectBeneficiaries.logSheetPdf.phoneAccount',
    minWidth: 10,
    maxWidth: 18,
    fitText: true,
  },
  {
    key: 'formNumber',
    translationKey: 'projectBeneficiaries.logSheetPdf.formNumber',
    minWidth: 9,
    maxWidth: 15,
    fitText: true,
  },
];

const TRAINING_COLUMNS = [
  { key: 'number', translationKey: 'projectBeneficiaries.logSheetPdf.number', minWidth: 7, maxWidth: 10 },
  {
    key: 'beneficiary',
    translationKey: 'projectBeneficiaries.logSheetPdf.beneficiary',
    minWidth: 24,
    maxWidth: 40,
  },
  { key: 'nationalId', translationKey: 'projectBeneficiaries.nationalId', minWidth: 16, maxWidth: 27 },
  {
    key: 'sex',
    translationKey: 'projectBeneficiaries.logSheetPdf.sex',
    minWidth: 7,
    maxWidth: 9,
  },
  { key: 'gvh', translationKey: 'location.locationType.2', minWidth: 16, maxWidth: 29 },
  { key: 'village', translationKey: 'location.locationType.3', minWidth: 16, maxWidth: 28 },
  {
    key: 'formNumber',
    translationKey: 'projectBeneficiaries.logSheetPdf.formNumber',
    minWidth: 13,
    maxWidth: 22,
  },
];

const personSex = (value) => {
  const normalized = String(value || '').trim().toLowerCase();
  if (['f', 'female', 'woman', 'mkazi'].includes(normalized)) return 'F';
  if (['m', 'male', 'man', 'mwamuna'].includes(normalized)) return 'M';
  if (['o', 'other'].includes(normalized)) return 'O';
  return String(value || '').trim();
};

const fitTextToLines = (doc, text, width, maxLines) => {
  const wrapped = doc.splitTextToSize(text, width);
  const lines = (Array.isArray(wrapped) ? wrapped : [wrapped]).slice(0, maxLines);
  if (wrapped.length > maxLines) {
    let lastLine = lines[maxLines - 1];
    while (lastLine && doc.getTextWidth(`${lastLine}...`) > width) {
      lastLine = lastLine.slice(0, -1).trimEnd();
    }
    lines[maxLines - 1] = `${lastLine}...`;
  }
  return lines;
};

const addHeaderText = (doc, label, value, x, y, width, maxLines = 2) => {
  const text = `${label}: ${value || ''}`;
  doc.text(fitTextToLines(doc, text, width, maxLines), x, y);
};

const fitCellText = (doc, cell, value, columnWidth) => {
  const text = String(value || '');
  if (!text) return;
  const padding = Number(cell.styles.cellPadding || 0) * 2;
  const availableWidth = Math.max(0, columnWidth - padding);
  const currentSize = cell.styles.fontSize || WORK_BODY_FONT_SIZE;
  doc.setFontSize(currentSize);
  const textWidth = doc.getTextWidth(text);
  if (textWidth > availableWidth) {
    // Keep identifiers on one line; only reduce the text as far as is needed.
    cell.styles.fontSize = Math.max(4.2, (currentSize * availableWidth) / textWidth);
  }
};

const calculateColumnWidth = (doc, values, header, minWidth, maxWidth, bodyFontSize, headFontSize) => {
  doc.setFontSize(bodyFontSize);
  const valueWidth = Math.max(0, ...values.map((value) => doc.getTextWidth(String(value || ''))));
  doc.setFontSize(headFontSize);
  const headerWidth = doc.getTextWidth(header);
  const desiredWidth = Math.max(valueWidth, headerWidth) + 1.4;
  return Math.max(minWidth, Math.min(maxWidth, desiredWidth));
};

const drawPageHeader = (doc, translate, values) => {
  const training = values.projectType === 'TRAINING';
  // The compressed logo is embedded at build time and reused on each PDF page.
  doc.addImage(malawiCoatOfArms, 'PNG', PAGE.left, PAGE.top, 18, 18);
  doc.addImage(malawiCoatOfArms, 'PNG', PAGE.width - PAGE.right - 18, PAGE.top, 18, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.text(translate(`projectBeneficiaries.logSheetPdf.${training ? 'trainingTitle' : 'title'}`), PAGE.width / 2, 12, { align: 'center' });
  doc.setFontSize(training ? TABLE_FONT_SIZE : 6.5);
  doc.text(translate(`projectBeneficiaries.logSheetPdf.${training ? 'trainingSubtitle' : 'subtitle'}`), PAGE.width / 2, 19, { align: 'center' });
  doc.setFontSize(training ? TABLE_FONT_SIZE : 5.5);
  addHeaderText(doc, translate('location.locationType.0'), values.location, 6, 27, 47);
  if (training) {
    addHeaderText(doc, translate('location.locationType.1'), values.constituency, 6, 37, 47);
    const label = (key) => translate(`projectBeneficiaries.logSheetPdf.${key}`);
    addHeaderText(doc, label('trainingProgramme'), values.programme, 54, 27, 59);
    addHeaderText(doc, label('trainingName'), values.projectName, 114, 27, 142);
    addHeaderText(doc, label('code'), values.code, 257, 27, 34);
    addHeaderText(doc, label('trainingModules'), values.modules, 54, 37, 92);
    addHeaderText(doc, label('trainingDates'), values.dates, 150, 37, 68);
    addHeaderText(doc, label('trainingMicroCatchmentName'), values.microCatchment, 222, 37, 69);
    return;
  }
  addHeaderText(doc, translate('projectBeneficiaries.logSheetPdf.microCatchment'), values.microCatchment, 54, 27, 59);
  addHeaderText(doc, translate('projectBeneficiaries.logSheetPdf.sector'), values.sector, 114, 27, 49);
  addHeaderText(doc, translate('projectBeneficiaries.logSheetPdf.projectName'), values.projectName, 164, 27, 92);
  addHeaderText(doc, translate('projectBeneficiaries.logSheetPdf.code'), values.code, 257, 27, 34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  addHeaderText(doc, translate('projectBeneficiaries.logSheetPdf.subActivity'), values.subActivity, 6, 37, 140);
  addHeaderText(doc, translate('projectBeneficiaries.logSheetPdf.unitOfMeasure'), values.unitOfMeasure, 150, 37, 141);
  doc.setFont('helvetica', 'normal');
};

export const downloadLogSheetPdf = ({
  project, beneficiaries, isGroup = false, translate,
}) => {
  const training = project?.projectType === 'TRAINING';
  const topics = [...(project?.trainingTopics || [])].sort((a, b) => Number(a.sequence) - Number(b.sequence));
  const projectWorkingDays = Number(project?.workingDays);
  const fallbackWorkingDays = Number.isFinite(projectWorkingDays)
    ? Math.max(0, Math.floor(projectWorkingDays))
    : 0;
  const workingDays = training && topics.length ? topics.length : fallbackWorkingDays;
  const projectLocation = locationFormatter(project?.location);
  const subActivity = project?.subActivity || project?.activity?.subActivity || firstValue(
    [project?.jsonExt, project?.activity?.jsonExt],
    ['sub_activity', 'subActivity'],
  );
  const unitOfMeasure = project?.unitOfMeasure || project?.activity?.unitOfMeasure || firstValue(
    [project?.jsonExt, project?.activity?.jsonExt],
    ['unit_of_measure', 'unitOfMeasure'],
  );
  // A4 landscape is explicit so browser/printer defaults cannot fall back to Letter.
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bodyFontSize = training ? TABLE_FONT_SIZE : WORK_BODY_FONT_SIZE;
  const headFontSize = training ? TABLE_FONT_SIZE : WORK_HEAD_FONT_SIZE;
  const staticColumns = (training ? TRAINING_COLUMNS : WORK_COLUMNS).map((column) => ({
    ...column,
    header: translate(column.translationKey),
  }));
  const sortedBeneficiaries = [...(beneficiaries || [])].sort((left, right) => {
    const leftPerson = isGroup ? (left.group?.primaryRecipient || left.group?.head) : left.individual;
    const rightPerson = isGroup ? (right.group?.primaryRecipient || right.group?.head) : right.individual;
    const firstNameOrder = (leftPerson?.firstName || '').localeCompare(
      rightPerson?.firstName || '', undefined, { sensitivity: 'base' },
    );
    if (firstNameOrder !== 0) return firstNameOrder;

    return (leftPerson?.lastName || '').localeCompare(
      rightPerson?.lastName || '', undefined, { sensitivity: 'base' },
    );
  });
  const beneficiaryConstituencies = new Set();
  const body = sortedBeneficiaries.map((row, index) => {
    const person = isGroup ? (row.group?.primaryRecipient || row.group?.head) : row.individual;
    const identifiers = beneficiaryIdentifiers(row, isGroup);
    const location = locationFormatter(isGroup ? row.group?.location : row.individual?.location);
    if (training && location[1]) beneficiaryConstituencies.add(location[1]);

    const values = {
      number: index + 1,
      beneficiary: [person?.firstName, person?.lastName].filter(Boolean).join(' '),
      nationalId: identifiers.nationalId,
      sex: personSex(identifiers.sex),
      ta: location[1] || '',
      gvh: location[2] || '',
      village: location[3] || '',
      phoneAccount: identifiers.paymentAccount || identifiers.phoneNumber || '',
      formNumber: identifiers.formNumber,
    };
    return [...staticColumns.map(({ key }) => values[key]), ...Array(workingDays).fill('')];
  });
  const measuredStaticColumns = staticColumns.map((column, index) => ({
    ...column,
    width: calculateColumnWidth(
      doc,
      body.map((row) => row[index]),
      column.header,
      column.minWidth,
      column.maxWidth,
      bodyFontSize,
      headFontSize,
    ),
  }));
  const contentWidth = PAGE.width - PAGE.left - PAGE.right;
  const staticColumnsWidth = measuredStaticColumns.reduce((total, column) => total + column.width, 0);
  const availableDayWidth = contentWidth - staticColumnsWidth;
  const minimumDayWidth = training ? TOPIC_COLUMN_MIN_WIDTH : DAY_COLUMN_MIN_WIDTH;
  const daysPerPage = Math.max(1, Math.floor(availableDayWidth / minimumDayWidth));
  const dayGroupCount = workingDays ? Math.ceil(workingDays / daysPerPage) : 1;
  const daysPerGroup = workingDays ? Math.ceil(workingDays / dayGroupCount) : 0;
  const dayGroups = Array.from({ length: dayGroupCount }, (_, index) => ({
    start: index * daysPerGroup,
    count: Math.min(daysPerGroup, workingDays - (index * daysPerGroup)),
  }));
  const headerValues = {
    projectType: project?.projectType,
    programme: project?.benefitPlan?.name,
    modules: [...new Set(topics.map((topic) => topic.module?.name).filter(Boolean))].join(', ')
      || project?.trainingModules?.map((module) => module.name).join(', '),
    dates: [project?.sessionStartDate || '', project?.sessionEndDate || ''].join(' - '),
    location: projectLocation[0],
    constituency: projectLocation[1] || [...beneficiaryConstituencies].join(', '),
    microCatchment: project?.microCatchment?.name,
    sector: project?.activity?.name,
    projectName: project?.name,
    code: project?.code,
    subActivity,
    unitOfMeasure,
  };

  if (training && topics.length) {
    const label = (key) => translate(`projectBeneficiaries.logSheetPdf.${key}`);
    autoTable(doc, {
      startY: TOPIC_KEY_START_Y,
      margin: { left: PAGE.left, right: PAGE.right, top: TOPIC_KEY_START_Y, bottom: PAGE.bottom },
      head: [[label('topicKeyModule'), label('topicKeyCode'), label('topicKeyName')]],
      body: topics.map((topic) => [topic.module?.name || '', topic.code || String(topic.sequence), topic.name || '']),
      theme: 'grid',
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: { fontSize: TABLE_FONT_SIZE, cellPadding: 1.5, overflow: 'linebreak' },
      headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0] },
      columnStyles: {
        0: { cellWidth: 85 },
        1: { cellWidth: 34 },
      },
      didDrawPage: () => {
        drawPageHeader(doc, translate, headerValues);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.text(label('topicKeyTitle'), PAGE.left, TABLE_START_Y);
      },
    });
    doc.addPage();
  }

  dayGroups.forEach(({ start, count }, groupIndex) => {
    if (groupIndex > 0) doc.addPage();
    const dayColumnCount = training ? count : daysPerGroup;
    const dayColumnWidth = dayColumnCount ? availableDayWidth / dayColumnCount : 0;
    const segmentBody = body.map((row) => [
      ...row.slice(0, measuredStaticColumns.length),
      ...row.slice(measuredStaticColumns.length + start, measuredStaticColumns.length + start + count),
    ]);
    const segmentHeaders = measuredStaticColumns.map((column) => column.header);
    const isTopicHeader = ({ section, row }) => training && section === 'head' && row.index === 1;
    const head = count > 0 ? [[
      ...measuredStaticColumns.map((column) => ({ content: column.header, rowSpan: 2 })),
      {
        content: translate(`projectBeneficiaries.logSheetPdf.${training ? 'trainingAttendance' : 'amountOfWorkDone'}`),
        colSpan: count,
      },
    ], Array.from({ length: count }, (_, dayIndex) => (
      training ? (topics[start + dayIndex]?.code
        || String(start + dayIndex + 1)) : `${translate('project.day')}\n${start + dayIndex + 1}`
    ))] : [segmentHeaders];
    const columnStyles = measuredStaticColumns.reduce((styles, column, index) => {
      styles[index] = {
        cellWidth: column.width,
        ...(column.wrap ? { overflow: 'linebreak' } : {}),
      };
      return styles;
    }, {});
    for (let dayIndex = 0; dayIndex < count; dayIndex += 1) {
      columnStyles[measuredStaticColumns.length + dayIndex] = { cellWidth: dayColumnWidth };
    }

    autoTable(doc, {
      startY: TABLE_START_Y,
      head,
      body: segmentBody,
      theme: 'grid',
      showHead: 'everyPage',
      margin: {
        left: PAGE.left, right: PAGE.right, top: TABLE_START_Y, bottom: PAGE.bottom,
      },
      styles: {
        fontSize: bodyFontSize,
        cellPadding: 0.35,
        halign: 'center',
        valign: 'middle',
        overflow: training ? 'linebreak' : 'ellipsize',
        lineWidth: 0.14,
        lineColor: [80, 80, 80],
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        fontSize: headFontSize,
        overflow: 'linebreak',
        lineWidth: 0.22,
        lineColor: [40, 40, 40],
      },
      columnStyles,
      didDrawPage: () => drawPageHeader(doc, translate, headerValues),
      didParseCell: (data) => {
        if (isTopicHeader(data)) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(TABLE_FONT_SIZE);
          data.cell.styles.minCellHeight = doc.getTextWidth(String(data.cell.raw)) + 2;
          data.cell.text = [''];
        }
        const column = measuredStaticColumns[data.column.index];
        if (data.section === 'body' && column?.fitText) {
          fitCellText(doc, data.cell, data.cell.raw, column.width);
        }
      },
      didDrawCell: (data) => {
        if (isTopicHeader(data)) {
          const { cell } = data;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(TABLE_FONT_SIZE);
          const code = String(cell.raw);
          // A 90-degree rotation places the baseline to the right of the glyphs.
          doc.text(code, cell.x + cell.width / 2 + 1, cell.y + (cell.height + doc.getTextWidth(code)) / 2, { angle: 90 });
        }
      },
    });
  });

  const printDate = new Intl.DateTimeFormat(undefined, {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date());
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFontSize(5.5);
    doc.text(`${translate('projectBeneficiaries.logSheetPdf.printDate')}: ${printDate}`, PAGE.left, PAGE.height - 3);
    doc.text(`${page}/${pages}`, PAGE.width - PAGE.right, PAGE.height - 3, { align: 'right' });
  }

  const filenamePart = (project?.code || project?.name || 'project').replace(/[^a-z0-9_-]+/gi, '_');
  doc.save(`log_sheet_${filenamePart}.pdf`);
};
