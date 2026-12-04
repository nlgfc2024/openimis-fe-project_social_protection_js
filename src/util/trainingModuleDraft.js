// Keep only module IDs for an unsaved Training in this browser tab.
const keyFor = (programmeId) => `projectSocialProtection.trainingModuleDraft.${programmeId}`;

export const readTrainingModuleDraft = (programmeId) => {
  if (!programmeId) return null;
  try {
    const raw = window.sessionStorage.getItem(keyFor(programmeId));
    if (raw === null) return null;
    const ids = JSON.parse(raw);
    return Array.isArray(ids) && ids.every((id) => typeof id === 'string') ? ids : null;
  } catch (_) {
    return null;
  }
};

export const saveTrainingModuleDraft = (programmeId, modules) => {
  if (!programmeId) return;
  try {
    window.sessionStorage.setItem(keyFor(programmeId), JSON.stringify(modules.map((module) => module.id)));
  } catch (_) {
    // Storage can be disabled; normal selection and saving must still work.
  }
};

export const clearTrainingModuleDraft = (programmeId) => {
  if (!programmeId) return;
  try {
    window.sessionStorage.removeItem(keyFor(programmeId));
  } catch (_) {
    // No draft exists when browser storage is unavailable.
  }
};
