/**
 * Composite Command executing multiple commands atomically in undo/redo history.
 */
export class BatchCommand {
  #commands;

  constructor(commands, label = 'Batch Action') {
    this.#commands = [...commands];
    this.label = label;
  }

  execute() {
    for (const cmd of this.#commands) {
      cmd.execute();
    }
  }

  undo() {
    for (let i = this.#commands.length - 1; i >= 0; i--) {
      this.#commands[i].undo();
    }
  }
}
