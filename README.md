# Project social protection frontend

## Deployment type for other modules

The deployment type comes from the backend's `project_type` (`WORK` or `TRAINING`),
and a missing value counts as `WORK`. Other modules read it through the ref
`projectSocialProtection.isTrainingDeployment`, a function of the modules manager:

```js
const isTraining = modulesManager.getRef('projectSocialProtection.isTrainingDeployment');
if (isTraining?.(modulesManager)) { /* training-only UI */ }
```

## Micro-catchments on project lists

The project and training lists show Micro-Catchment and Hotspot filters and columns (including the CSV export).
Programmes that don't use micro-catchments (e.g. the urban UMEP) turn them off in the `fe-project_social_protection`
module configuration:

```json
{ "showMicroCatchments": false }
```

The default is `true`. The training creation form has its own field settings (next section).

## Location levels on project screens

Projects sit at the second location level (the TA) by default: the filter and the form show District and TA, and the
list shows both. Set `locationLevels` to `3` to add the next level (e.g. UMEP's City, Constituency and Ward):

```json
{ "locationLevels": 3 }
```

The filter and list then add the third level, and in the form that level becomes the project's location, with the TA
as the step to it. The form's `location` field settings apply to both pickers. Labels come from
`location.locationType.<level>`, so each instance's language pack names the levels. Only `2` and `3` are accepted;
anything else counts as `2`.

## Configurable Training creation fields

The creation form obtains its field settings from the backend's
`projectTrainingFormConfig` query. Configure `training_form.fields` in Django admin
under **project_social_protection / backend / 1.0.0**. Each field accepts `visible`,
`required`, `readOnly`, and a typed `default` where applicable. See the backend's
`training-form-config.example.json` for all field names and a complete example.
Merge it with existing module configuration and reload the page after saving.
No frontend rebuild is required for later configuration changes.

Creation defaults do not overwrite an existing record. Hidden fields do not leave
empty layout cells or use CSS hiding; hidden module metadata still loads so the
derived topic count stays correct. Programme, initial status and topic count
remain system-controlled. WORK fields keep their current behavior.

## Training form modules

When the backend deployment type is TRAINING, the form shows programme modules
instead of a work Activity. Creation loads every catalogue page and preselects
programme modules. With `trainingModules.visible: true` and `readOnly: false`,
users can choose modules and the form sends their `moduleIds`. The backend
validates programme membership and derives the topic count and order. Selection
can change on the details page until attendance has been recorded, including
attendance subsequently cleared. The number of topics remains read-only.
WORK fields and payloads are unchanged.

Unsaved module selections survive refresh within the same browser tab, separately
for each programme. Only module IDs are stored in session storage. A successful
create or the form's Back action clears that draft; a failed save keeps it.
Hidden/read-only fields use programme defaults, and existing Trainings use their
saved selection rather than a creation draft.

Requires the backend topic-list migrations and companion language-pack labels.
Related: nlgfc2024/openimis-be-project_social_protection_py#21,
nlgfc2024/openimis-be-project_social_protection_py#26 and
nlgfc2024/openimis-be-project_social_protection_py#28.
Training attendance uses ordered topic codes as checkbox
columns, with topic names available on hover. Each module has a read-only
completion column showing the backend enrollment's moduleCompletion values for
saved rows. Only rows with unsaved attendance edits in the open grid get a local
preview; undoing the edits restores the backend values. Percentages show one
decimal, truncated to avoid rounding a value below a payroll threshold up to it
(35/44 shows 79.5%). The UI does not apply payment thresholds or display pass/fail.
Saving waits for mutation confirmation before discarding edits; failed saves keep
the editor open. WORK retains numbered day columns.

## Training module catalogue

The catalogue is under **Administration > Training modules**, at
`/front/trainingModules`. Viewing requires Activity search right **208001**;
create, edit, and delete require **208002**, **208003**, and **208004** respectively.

Each module has a **Minimum attendance (%)** (default 80, above 0 and at most 100):
the share of its topics a participant must attend before the attendance-grant
rule pays them. The list shows it next to the topic count.

If a deployment configures `fe-core.menus`, its Administration submenu list must
include the contribution ID below. The core menu renderer hides contributions
that are omitted from a configured list, even when the user has the required right.

Add this entry to the existing `AdminMainMenu.submenus` array in the frontend
`fe-core` ModuleConfiguration, using an available position and preserving the
other entries:

```json
{
  "id": "projectSocialProtection.trainingModules",
  "position": 11,
  "name": "Training modules"
}
```

Reload the application after changing menu configuration. The page manages module
names, programme links, and ordered topics; participant attendance is separate.

For programme-specific fields, add `training_form.programs.202646268.fields` (RMEP)
and `training_form.programs.<UPG_PROGRAM_CODE>.fields` (UPG) to that backend configuration.
These override shared fields per property. The creation page requests effective
rules for its selected BenefitPlan; the backend matches the programme code. Replace `<UPG_PROGRAM_CODE>` with its actual code.
See the backend `training-form-config.example.json` for both programmes.

Deployment gating uses the backend `project_social_protection.project_type`
configuration loaded at application boot. Mark that backend ModuleConfiguration
**Is exposed** so the frontend can read it; do not expose configurations containing
credentials. No duplicate frontend `project_type` setting is required. Missing
configuration defaults to WORK and hides the Training Modules menu and page.
WORK project and enrollment queries omit session dates, training topics/modules,
and module completion fields. Reload the application after changing deployment type.

Setting `trainingModules.readOnly: true` shows a read-only module summary;
`trainingModules.visible: false` hides it while metadata still loads for validation
and topic counts. New Trainings with either setting use all programme modules.
Existing Trainings retain their selection. Creation loads
`projectProgrammeModules`, which requires project search/create/update permission
and programme access, not catalogue-management permission. Details preserve the
Training's saved module membership and topic order.

Shared WORK attendance behavior also changes: Save waits for mutation completion,
failures display an alert and preserve edits, and Cancel restores the saved rows.
These changes apply to PWP as well as TRAINING.

The expected curriculum sizes are 29 topics for one programme and 18 for the
other. Regression checks cover all topic columns and edit controls at both sizes. The backend storage limit of 32767 topics is not a browser capacity
guarantee. The grid renders visible beneficiary rows times topic columns; these structural checks
are not a browser performance benchmark. No topics are silently
omitted from Training attendance. Very large curricula need topic windowing or
virtualization before rollout.
