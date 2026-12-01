// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`): create a note or a to-do in Joplin
// (a report written by Gladys, "buy bread" dictated to a voice scene, a
// reminder in two hours), and check a to-do by its title (the dishwasher is
// done: "empty the dishwasher" can wait no more, or is done by a sensor).
// A failure throws an ActionFailure: Gladys shows it in red.
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async create_note(hub, { fields = {} }) {
    return hub.createNote({
      title: fields.title,
      body: fields.body,
      notebook: fields.notebook,
      todo: fields.todo,
      due: fields.due,
      dueInMinutes: fields.due_in_minutes,
    });
  },
  async complete_todo(hub, { fields = {} }) {
    const done = await hub.completeByTitle({ title: fields.title, notebook: fields.notebook });
    return {
      note_id: done.note_id,
      task_title: done.task_title,
      notebook_name: done.notebook_name,
    };
  },
};
