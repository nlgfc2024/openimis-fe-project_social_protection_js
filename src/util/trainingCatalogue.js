export const moveTopic = (topics, index, offset) => {
  const next = index + offset;
  if (index < 0 || index >= topics.length || next < 0 || next >= topics.length) return topics;
  const ordered = [...topics];
  [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
  return ordered;
};

// Matches the backend: above 0, at most 100, at most two decimals.
export const DEFAULT_MINIMUM_ATTENDANCE_PERCENTAGE = '80';
export const validMinimumAttendance = (value) => {
  const text = String(value ?? '').trim();
  return /^\d+(\.\d{1,2})?$/.test(text) && Number(text) > 0 && Number(text) <= 100;
};

// The backend returns two decimals ("80.00"); show "80" and "90.5".
export const formatPercentage = (value) => (value === null || value === undefined || value === ''
  ? '' : String(Number(value)));

export const validTrainingModule = (module) => {
  if (!module?.name?.trim() || module.name.trim().length > 255 || !module.programmes?.length
      || !module.topics?.length || !validMinimumAttendance(module.minimumAttendancePercentage)) return false;
  const codes = module.topics.map((topic) => topic.code?.trim());
  return new Set(codes).size === codes.length && module.topics.every((topic) => (
    topic.code?.trim() && topic.code.trim().length <= 64
    && topic.name?.trim() && topic.name.trim().length <= 255
  ));
};

export const trainingModuleInput = (module, decodeId) => ({
  name: module.name.trim(),
  minimumAttendancePercentage: String(module.minimumAttendancePercentage).trim(),
  programmeIds: module.programmes.map((plan) => decodeId(plan.id)),
  topics: module.topics.map((topic) => ({
    ...(topic.id ? { id: topic.id } : {}), code: topic.code.trim(), name: topic.name.trim(),
  })),
});

export const trainingCatalogueError = (response, fallback) => {
  const errors = response?.payload?.errors || response?.errors || response?.error;
  if (typeof errors === 'string') return errors;
  if (!Array.isArray(errors) || !errors.length) return fallback;
  return errors.map((error) => (typeof error === 'string' ? error : error.detail || error.message || fallback)).join(' ');
};
