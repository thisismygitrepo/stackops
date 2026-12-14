import { open as openRoutines } from "./routines.js";

// `devops routines new`, wherever it is opened: the Routines page with its dialog for picking the prompt, the script or the layout, in
// place of a form with a box to type its name into.
export const open = (context) => openRoutines(context, { preset: { new_routine: true } });
